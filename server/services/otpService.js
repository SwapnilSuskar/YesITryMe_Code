import crypto from "crypto";
import twilio from "twilio";
import SignupOtp from "../models/SignupOtp.js";

const OTP_TTL_MS = 5 * 60 * 1000;
const MAX_OTP_ATTEMPTS = 5;

function hashOtp(mobile, otp) {
  const secret = process.env.JWT_SECRET || "yesitryme-otp-fallback";
  return crypto
    .createHmac("sha256", secret)
    .update(`${mobile}:${String(otp).trim()}`)
    .digest("hex");
}

function getTwilioConfig() {
  const accountSid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const authToken = process.env.TWILIO_AUTH_TOKEN?.trim();
  const fromNumber = process.env.TWILIO_PHONE_NUMBER?.trim();
  const isPlaceholder = (v) => !v || v.startsWith("your_");
  if (isPlaceholder(accountSid) || isPlaceholder(authToken) || isPlaceholder(fromNumber)) {
    return null;
  }
  return { accountSid, authToken, fromNumber };
}

async function storeSignupOtp(mobile, otp) {
  const otpHash = hashOtp(mobile, otp);
  const expiresAt = new Date(Date.now() + OTP_TTL_MS);
  await SignupOtp.findOneAndUpdate(
    { mobile },
    { $set: { otpHash, expiresAt, attempts: 0 } },
    { upsert: true, new: true }
  );
}

export const generateAndSendOtp = async (mobile) => {
  try {
    if (!mobile || !/^\d{10}$/.test(mobile)) {
      throw new Error("Valid 10-digit mobile number is required.");
    }
    const otp = crypto.randomInt(100000, 1000000).toString();
    await storeSignupOtp(mobile, otp);

    const twilioConfig = getTwilioConfig();
    if (!twilioConfig) {
      throw new Error("Twilio credentials not set in environment.");
    }
    const client = twilio(twilioConfig.accountSid, twilioConfig.authToken);
    const toNumber = `+91${mobile}`;
    const message = `Your YesITryMe OTP is: ${otp}. It is valid for 5 minutes.`;
    await client.messages.create({
      body: message,
      from: twilioConfig.fromNumber,
      to: toNumber,
    });
    return true;
  } catch (error) {
    console.error("Failed to generate/send OTP:", error.message);
    return false;
  }
};

export const verifyOtp = async (mobile, otp) => {
  const record = await SignupOtp.findOne({ mobile });
  if (!record) {
    return false;
  }
  if (Date.now() > new Date(record.expiresAt).getTime()) {
    await SignupOtp.deleteOne({ _id: record._id });
    return false;
  }
  if (record.attempts >= MAX_OTP_ATTEMPTS) {
    await SignupOtp.deleteOne({ _id: record._id });
    return false;
  }

  const expectedHash = hashOtp(mobile, otp);
  const a = Buffer.from(record.otpHash, "hex");
  const b = Buffer.from(expectedHash, "hex");
  const matches = a.length === b.length && crypto.timingSafeEqual(a, b);

  if (!matches) {
    await SignupOtp.updateOne({ _id: record._id }, { $inc: { attempts: 1 } });
    return false;
  }

  await SignupOtp.deleteOne({ _id: record._id });
  return true;
};

export const sendSignupOtp = async (req, res) => {
  try {
    const { mobile } = req.body;
    if (!mobile || !/^\d{10}$/.test(mobile)) {
      return res
        .status(400)
        .json({ message: "Valid 10-digit mobile number is required." });
    }

    const otp = crypto.randomInt(100000, 1000000).toString();
    await storeSignupOtp(mobile, otp);

    const twilioConfig = getTwilioConfig();
    if (twilioConfig) {
      const client = twilio(twilioConfig.accountSid, twilioConfig.authToken);
      await client.messages.create({
        body: `Your YesITryMe OTP is: ${otp}. It is valid for 5 minutes.`,
        from: twilioConfig.fromNumber,
        to: `+91${mobile}`,
      });

      return res.status(200).json({
        message: "OTP sent successfully!",
        expiresIn: "5 minutes",
      });
    }

    // Backward-compatible fallback while Twilio credentials are not configured,
    // so live signup continues working without disruption.
    console.warn(
      "[OTP] Twilio credentials are not configured; returning OTP in response for backward compatibility."
    );
    return res.status(200).json({
      message: "OTP generated successfully!",
      otp,
      expiresIn: "5 minutes",
    });
  } catch (error) {
    console.error("sendSignupOtp error:", error.message);
    return res.status(500).json({
      message: "Failed to generate OTP.",
      error:
        process.env.NODE_ENV === "development"
          ? error.message
          : "Internal server error",
    });
  }
};

// Verify OTP for signup
export const verifySignupOtp = async (req, res) => {
  try {
    const { mobile, otp } = req.body;

    if (!mobile || !otp) {
      return res.status(400).json({
        message: "Mobile number and OTP are required.",
      });
    }

    const isValid = await verifyOtp(mobile, otp);

    if (isValid) {
      res.status(200).json({
        message: "OTP verified successfully!",
        success: true,
      });
    } else {
      res.status(400).json({
        message: "Invalid or expired OTP.",
        success: false,
      });
    }
  } catch (error) {
    console.error("verifySignupOtp error:", error.message);
    res.status(500).json({
      message: "Failed to verify OTP.",
      error:
        process.env.NODE_ENV === "development"
          ? error.message
          : "Internal server error",
    });
  }
};

// Send User ID and password to user after successful registration
export const sendUserIdAndPassword = async (mobile, userId, password) => {
  try {
    const twilioConfig = getTwilioConfig();
    if (!twilioConfig) {
      console.error("Twilio credentials not set in environment.");
      return false;
    }

    const client = twilio(twilioConfig.accountSid, twilioConfig.authToken);
    const toNumber = `+91${mobile}`;
    const message = `Welcome to Your YesITryMe digital marketing opportunity! Your login credentials:\nUser ID: ${userId}\nPassword: ${password}\n\nPlease keep these safe for login. Do not share with anyone.`;

    await client.messages.create({
      body: message,
      from: twilioConfig.fromNumber,
      to: toNumber,
    });
    return true;
  } catch (error) {
    console.error("Failed to send credentials SMS:", error.message);
    return false;
  }
};
