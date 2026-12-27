import {
  BanknoteArrowDown,
  BanknoteArrowUp,
  BarChart3,
  BookOpen,
  Briefcase,
  Clapperboard,
  Coins,
  CreditCard,
  Eye,
  Images,
  Package,
  PiggyBank,
  Quote,
  ReceiptIndianRupee,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  Sparkles,
  Store,
  Tv,
  UserCog,
  Users,
  Wallet,
  Zap,
} from "lucide-react";
import { FRANCHISES_ENABLED } from "../../../config/features";

/**
 * Every live tool on the admin home, grouped by what it is for.
 *
 * A tool has either `to` (a router path) or `href` (an in-page anchor).
 * `tone` is a key of toneChip in design/tokens.js and is chosen by meaning,
 * one hue per kind of work, so a section reads as one block rather than a
 * rainbow:
 *   blue    people            amber   KYC (needs review)
 *   emerald money in / held   indigo  money out
 *   orange  packages          rose    shop
 *   sky     analytics         violet  content
 * `keywords` are extra search terms that never render.
 * `badge: "kycPending"` shows the pending-KYC count on that tile.
 *
 * Retired tiles (Referral Manager, Activation Tracker, Course Manager) were
 * commented out on the old page and are deliberately not listed here.
 */
export const ADMIN_TOOL_SECTIONS = [
  {
    id: "users",
    label: "Users & KYC",
    tools: [
      ...(FRANCHISES_ENABLED
        ? [
            {
              id: "franchises",
              title: "Franchises",
              description: "Assign PIN codes and manage territories",
              to: "/admin/franchises",
              icon: Store,
              tone: "blue",
              keywords: ["franchise", "territory", "district", "pincode"],
            },
          ]
        : []),
      {
        id: "user-management",
        title: "User Management",
        description: "Search, edit and manage all users",
        href: "#admin-users",
        icon: Users,
        tone: "blue",
        keywords: ["members", "accounts", "table"],
      },
      {
        id: "kyc",
        title: "KYC Management",
        description: "Review applications",
        to: "/admin/kyc",
        icon: ShieldCheck,
        tone: "amber",
        keywords: ["verification", "documents", "approve", "pending"],
        badge: "kycPending",
      },
      {
        id: "user-status",
        title: "User Status",
        description: "Manage account status",
        to: "/admin/user-status",
        icon: UserCog,
        tone: "blue",
        keywords: ["activate", "block", "members"],
      },
      {
        id: "user-dashboard-viewer",
        title: "User Dashboard Viewer",
        description: "View any user's dashboard data",
        to: "/admin/user-dashboard-viewer",
        icon: Eye,
        tone: "blue",
        keywords: ["members", "impersonate", "lookup"],
      },
    ],
  },
  {
    id: "payments",
    label: "Payments & wallets",
    tools: [
      {
        id: "payments",
        title: "Payment Manager",
        description: "Verify package payments",
        to: "/admin/payments",
        icon: CreditCard,
        tone: "emerald",
        keywords: ["upi", "screenshot", "approve", "verification"],
      },
      {
        id: "razorpay-payments",
        title: "Online Payments",
        description: "Razorpay orders & reviews",
        to: "/admin/razorpay-payments",
        icon: Zap,
        tone: "emerald",
        keywords: ["razorpay", "gateway", "online", "needs review"],
      },
      {
        id: "wallet-topups",
        title: "Wallet Top-Up Manager",
        description: "Approve top-ups",
        to: "/admin/wallet-topup-manager",
        icon: BanknoteArrowDown,
        tone: "emerald",
        keywords: ["smart wallet", "add money", "topup"],
      },
      {
        id: "wallet-manager",
        title: "Wallet Manager",
        description: "Manage wallets",
        to: "/admin/wallet-manager",
        icon: Wallet,
        tone: "emerald",
        keywords: ["balance", "smart wallet"],
      },
      {
        id: "funds",
        title: "Funds Management",
        description: "Manage finances",
        to: "/admin/funds",
        icon: PiggyBank,
        tone: "emerald",
        keywords: ["money", "income", "balance"],
      },
      {
        id: "payouts",
        title: "Payout Manager",
        description: "Manage payouts",
        to: "/admin/payouts",
        icon: BanknoteArrowUp,
        tone: "indigo",
        keywords: ["bank transfer", "withdraw", "pay out"],
      },
      {
        id: "coin-withdrawals",
        title: "Coin Withdrawal Requests",
        description: "Approve withdrawals",
        to: "/admin/coin-withdrawal-requests",
        icon: Coins,
        tone: "indigo",
        keywords: ["coins", "withdraw", "redeem"],
      },
    ],
  },
  {
    id: "packages",
    label: "Packages & shop",
    tools: [
      {
        id: "purchases",
        title: "Purchase Manager",
        description: "Track purchases",
        to: "/admin/purchases",
        icon: ShoppingBag,
        tone: "orange",
        keywords: ["packages", "orders", "buy"],
      },
      {
        id: "super-packages",
        title: "Super Package Manager",
        description: "Manage super packages",
        to: "/admin/super-packages",
        icon: Package,
        tone: "orange",
        keywords: ["pro package", "plans"],
      },
      {
        id: "super-package-payments",
        title: "Super Package Payments",
        description: "Approve payment verifications",
        to: "/admin/super-package-payments",
        icon: ReceiptIndianRupee,
        tone: "orange",
        keywords: ["pro package", "verify", "approve"],
      },
      {
        id: "product-manager",
        title: "Product Manager",
        description: "Manage products",
        to: "/admin/product-manager",
        icon: Store,
        tone: "rose",
        keywords: ["shop", "store", "catalog", "catalogue"],
      },
      {
        id: "product-orders",
        title: "Product Orders",
        description: "Verify shop payments",
        to: "/admin/product-orders",
        icon: ShoppingCart,
        tone: "rose",
        keywords: ["shop", "store", "orders"],
      },
    ],
  },
  {
    id: "analytics",
    label: "Recharge & analytics",
    tools: [
      {
        id: "analytics",
        title: "Analytics",
        description: "View insights",
        to: "/admin/analytics",
        icon: BarChart3,
        tone: "sky",
        keywords: ["reports", "stats", "charts", "growth"],
      },
      {
        id: "recharge-analysis",
        title: "Recharge Analysis",
        description: "Monitor mobile recharges",
        to: "/admin/recharge-analysis",
        icon: Smartphone,
        tone: "sky",
        keywords: ["mobile", "prepaid", "recharge"],
      },
      {
        id: "dth-analysis",
        title: "DTH Analysis",
        description: "Monitor DTH recharges",
        to: "/admin/dth-analysis",
        icon: Tv,
        tone: "sky",
        keywords: ["dth", "tv", "recharge"],
      },
    ],
  },
  {
    id: "content",
    label: "Content & services",
    tools: [
      {
        id: "course-content",
        title: "Course Content",
        description: "Manage course lessons",
        to: "/admin/course-content",
        icon: BookOpen,
        tone: "violet",
        keywords: ["courses", "lessons", "learning"],
      },
      {
        id: "video-tasks",
        title: "Video Tasks",
        description: "Manage videos",
        to: "/admin/video-tasks",
        icon: Clapperboard,
        tone: "violet",
        keywords: ["youtube", "social tasks", "watch"],
      },
      {
        id: "ai-tools",
        title: "AI Tools Manager",
        description: "Manage AI tools",
        to: "/admin/ai-tools",
        icon: Sparkles,
        tone: "violet",
        keywords: ["ai", "tools", "links"],
      },
      {
        id: "gallery",
        title: "Gallery Manager",
        description: "Upload and manage images",
        to: "/admin/gallery",
        icon: Images,
        tone: "violet",
        keywords: ["photos", "images", "pictures"],
      },
      {
        id: "quotes",
        title: "Motivation Quotes",
        description: "Manage quotes",
        to: "/admin/quotes",
        icon: Quote,
        tone: "violet",
        keywords: ["motivation", "daily quote"],
      },
      {
        id: "service-manager",
        title: "My Services",
        description: "Configure user flow",
        to: "/admin/service-manager",
        icon: Briefcase,
        tone: "violet",
        keywords: ["services", "flow", "configure"],
      },
    ],
  },
];

export const ADMIN_TOOL_COUNT = ADMIN_TOOL_SECTIONS.reduce(
  (sum, section) => sum + section.tools.length,
  0
);
