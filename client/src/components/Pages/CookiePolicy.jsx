import { Cookie, Mail } from "lucide-react";
import { Link } from "react-router-dom";

// Keep this list in step with what the client writes to localStorage
// (store/useAuthStore.js, store/useCartStore.js).
const STORED_ITEMS = [
  {
    name: "Login session",
    purpose: "Keeps you signed in and shows your account details as you move between pages.",
    duration: "Until you log out, your session expires, or you clear your browser data",
  },
  {
    name: "Shopping cart",
    purpose: "Remembers the products you have added to your cart.",
    duration: "Until you empty the cart or clear your browser data",
  },
  {
    name: "Admin session timer",
    purpose: "Signs administrators out automatically. It is set for admin accounts only.",
    duration: "8-hour session limit; removed at logout",
  },
];

const Section = ({ number, title, children }) => (
  <section className="bg-white p-6 rounded-2xl border border-gray-200 shadow-sm">
    <div className="flex items-center mb-4">
      <div className="w-9 h-9 flex-shrink-0 bg-[#FF4E00] text-white font-bold rounded-lg flex items-center justify-center mr-3 shadow-sm">
        {number}
      </div>
      <h2 className="text-2xl font-bold text-gray-800">{title}</h2>
    </div>
    <div className="text-gray-700 leading-relaxed space-y-4">{children}</div>
  </section>
);

const CookiePolicy = () => {
  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 via-white to-gray-100 mt-12">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="bg-white rounded-2xl shadow-2xl overflow-hidden">
          <div className="bg-gradient-to-r from-orange-50 via-white to-red-50 px-8 py-8 border-b border-orange-100">
            <div className="flex items-center space-x-3">
              <div className="w-10 h-10 flex-shrink-0 bg-gradient-to-r from-[#FF4E00] to-[#E64500] rounded-xl flex items-center justify-center shadow">
                <Cookie className="w-5 h-5 text-white" />
              </div>
              <div>
                <h1 className="text-2xl font-extrabold text-gray-900 tracking-tight">
                  YesITryMe Cookie Policy
                </h1>
                <p className="text-sm text-gray-600">Last updated: 27 December 2026</p>
              </div>
            </div>
          </div>

          <div className="p-4 sm:p-8 space-y-8">
            <Section number={1} title="Overview">
              <p>
                Cookies are small files a website saves in your browser. Browsers also offer a similar feature called
                local storage. This policy explains how YesITryMe uses these technologies and how you can control them.
              </p>
              <p>
                We use local storage to keep essential features working. We do not currently set advertising or
                analytics cookies of our own.
              </p>
            </Section>

            <Section number={2} title="What We Store in Your Browser">
              <ul className="space-y-3">
                {STORED_ITEMS.map((item) => (
                  <li key={item.name} className="bg-gray-50 p-4 rounded-xl">
                    <h3 className="font-semibold text-[#FF4E00]">{item.name}</h3>
                    <p className="text-sm">{item.purpose}</p>
                    <p className="text-sm text-gray-600 mt-1">Kept: {item.duration}</p>
                  </li>
                ))}
              </ul>
            </Section>

            <Section number={3} title="Third-Party Services">
              <p>Some features rely on other companies, whose own policies apply to any data they collect:</p>
              <ul className="list-disc pl-5 space-y-2">
                <li>
                  <strong>Razorpay</strong> provides online payment checkout and may set its own cookies, for example to
                  process payments securely and prevent fraud.
                </li>
                <li>
                  <strong>Google Fonts</strong> supplies fonts used on our pages. Your browser contacts Google to
                  download them.
                </li>
              </ul>
              <p>External websites we link to may also use cookies under their own policies.</p>
            </Section>

            <Section number={4} title="Your Choices">
              <p>
                You can block or delete cookies and site data in your browser settings. If you do, you will be signed
                out, your cart may be emptied, and login or payments may not work correctly.
              </p>
            </Section>

            <Section number={5} title="Updates & Contact">
              <p>
                We will update this page and the date above if our use of these technologies changes. To learn how we
                handle personal data, read our{" "}
                <Link to="/privacy-policy" className="text-orange-600 font-semibold underline">
                  Privacy Policy
                </Link>
                .
              </p>
              <p className="flex items-center">
                <Mail className="w-5 h-5 text-[#FF4E00] mr-2 flex-shrink-0" />
                <a href="mailto:YesITryMeofficial@gmail.com" className="text-[#FF4E00] break-all">
                  YesITryMeofficial@gmail.com
                </a>
              </p>
            </Section>
          </div>
        </div>
      </div>
    </div>
  );
};

export default CookiePolicy;
