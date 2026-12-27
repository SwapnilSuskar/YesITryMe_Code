import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useEffect } from 'react';
import Package from '../components/Pages/Package';
import About from '../components/Pages/About';
import Login from '../components/Auth/Login';
import Signup from '../components/Auth/Signup';
import AdminLogin from '../components/Auth/AdminLogin';
import TermsAndConditions from '../components/Pages/TermsAndConditions';
import PrivacyPolicy from '../components/Pages/PrivacyPolicy';
import CookiePolicy from '../components/Pages/CookiePolicy';
import Footer from '../components/UI/Footer';
import { Outlet } from 'react-router-dom';
import WelcomeBanner from '../components/UI/WelcomeBanner';
import MoreAboutDirector from '../components/UI/MoreAboutDirector';
import Navbar from '../components/Navbar';
import ForgotPassword from '../components/Auth/ForgotPassword';
import Dashboard from '../components/User/Dashboard';
import ContactUs from '../components/Pages/ContactUs';
import FAQ from '../components/Pages/FAQ';
import AdminDashboard from '../components/Admin/AdminDashboard';
import AdminActivationTracker from '../components/Admin/AdminActivationTracker';
import AdminAnalytics from '../components/Admin/AdminAnalytics';
import AdminPurchaseManager from '../components/Admin/AdminPurchaseManager';
import AdminRechargeAnalysis from '../components/Admin/AdminRechargeAnalysis';
import AdminDTHAnalysis from '../components/Admin/AdminDTHAnalysis';
import AdminWalletTopUpManager from '../components/Admin/AdminWalletTopUpManager';
import AdminFundsManager from '../components/Admin/AdminFundsManager';
import KycManager from '../components/Admin/KycManager';
import MotivationQuotes from '../components/Admin/MotivationQuotes';
import GalleryManager from '../components/Admin/GalleryManager';
import PaymentManager from '../components/Admin/PaymentManager';
import PayoutManager from '../components/Admin/PayoutManager';
import UserStatusManager from '../components/Admin/UserStatusManager';
import UserDashboardViewer from '../components/Admin/UserDashboardViewer';
import WalletManager from '../components/Admin/WalletManager';
import ProtectedAdminRoute from '../components/Admin/ProtectedAdminRoute';
import Profile from '../components/User/Profile';
import AffiliateLink from '../components/User/AffiliateLink';
import Leaderboard from '../components/User/Leaderboard';
import Team from '../components/User/Team';
import Courses from '../components/Pages/Course';
import KycDetailForm from '../components/User/KycDetailForm';
import Payout from '../components/User/Payout';
import WalletTransactions from '../components/User/WalletTransactions';
import TDSHistory from '../components/User/TDSHistory';
import Earnings from '../components/User/Earnings';
import MyTeam from '../components/User/MyTeam';
import DirectReferrals from '../components/User/DirectReferrals';
import SuccessfulDownline from '../components/User/SuccessfulDownline';
import Gallery from '../components/Pages/Gallery';
import CourseDetail from '../components/Pages/CourseDetail';
import Products from '../components/Pages/Products';
import ProductDetail from '../components/Pages/ProductDetail';
import ProductCart from '../components/Pages/ProductCart';
import ProductCheckout from '../components/Pages/ProductCheckout';
import ProductOrders from '../components/Pages/ProductOrders';
import ProductManager from '../components/Admin/ProductManager';
import CategoryManager from '../components/Admin/CategoryManager';
import SuperPackagePaymentManager from '../components/Admin/SuperPackagePaymentManager';
import SuperPackageManager from '../components/Admin/SuperPackageManager';
import SuperPackages from '../components/User/SuperPackages';
import Ebooks from '../components/Pages/Ebooks';
import AiTools from '../components/Pages/AiTools';
import AiToolsDetailer from '../components/Pages/AiToolsDetailer';
import WithdrawalRequests from '../components/Admin/WithdrawalRequests';
import AiToolManager from '../components/Admin/AiToolManager';
import SocialEarning from '../components/User/SocialEarning';
import VideoTasks from '../components/Admin/VideoTasks';
import CourseContentManager from '../components/Admin/CourseContentManager';
import PublicTask from '../components/Pages/PublicTask';
import VideoTaskDetail from '../components/User/VideoTaskDetail';
import Nominee from '../components/User/Nominee';
import Recharge from '../components/User/Recharge';
import MobileRecharge from '../components/User/MobileRecharge';
import DTHRecharge from '../components/User/DTHRecharge';
import PlanConfirmation from '../components/User/PlanConfirmation';
import RechargeSuccess from '../components/User/RechargeSuccess';
import NotFound from '../components/Pages/NotFound';
import MyServices from '../components/User/MyServices';
import ServiceManager from '../components/Admin/ServiceManager';
import AdminProductOrderManager from '../components/Admin/AdminProductOrderManager';
import AdminFranchises from '../components/Admin/AdminFranchises';
import MyFranchises from '../components/User/MyFranchises';
import { FRANCHISES_ENABLED } from '../config/features';
import AdminRazorpayPayments from '../components/Admin/AdminRazorpayPayments';

const LayoutWithNavbar = () => {
  const location = useLocation();

  // Scroll to top on route change
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);

  return (
    <>
      <Navbar />
      <Outlet />
      <Footer />
    </>
  );
};

// Admin layout with Navbar and Footer
const AdminLayout = () => {
  const location = useLocation();

  // Scroll to top on route change
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);

  return (
    <>
      <Navbar />
      <Outlet />
      <Footer />
    </>
  );
};

// Home page component that combines WelcomeBanner and MoreAboutDirector
const HomePage = () => (
  <>
    <WelcomeBanner />
    <MoreAboutDirector />
    <FAQ />
  </>
)

// Referral-aware home route
const HomeOrReferral = () => {
  // Scroll to top when component mounts
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  const urlParams = new URLSearchParams(window.location.search);
  const referrerCode = urlParams.get('referrer_code');
  if (referrerCode) {
    return <Navigate to={`/signup?referrer_code=${referrerCode}`} replace />;
  }
  return <HomePage />;
};

const AppRouter = () => {
  const location = useLocation();

  // Scroll to top on route change for routes without navbar
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);

  return (
    <Routes>
      {/* Special App Homepage Route (without navbar) */}

      {/* Grouped routes with Navbar */}
      <Route element={<LayoutWithNavbar />}>
        <Route path="/" element={<HomeOrReferral />} />
        <Route path="/login" element={<Login />} />
        <Route path="/signup" element={<Signup />} />
        <Route path="/admin/login" element={<AdminLogin />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/public-task" element={<PublicTask />} />
        <Route path="/terms" element={<TermsAndConditions />} />
        <Route path="/terms-and-conditions" element={<TermsAndConditions />} />
        <Route path="/terms-of-service" element={<TermsAndConditions />} />
        <Route path="/privacy" element={<PrivacyPolicy />} />
        <Route path="/privacy-policy" element={<PrivacyPolicy />} />
        <Route path="/cookies" element={<CookiePolicy />} />
        <Route path="/courses" element={<Courses />} />
        <Route path="/courses/:courseId" element={<CourseDetail />} />
        <Route path="/packages" element={<Package key="standard" />} />
        {/* Old footer URL; keep it working for bookmarks and shared links */}
        <Route path="/package" element={<Navigate to={{ pathname: '/packages', search: location.search }} replace />} />
        <Route path="/pro-packages" element={<Package key="pro" variant="pro" />} />
        <Route path="/ebooks" element={<Ebooks />} />
        <Route path="/super-packages" element={<SuperPackages />} />
        <Route path="/products" element={<Products />} />
        <Route path="/products/:id" element={<ProductDetail />} />
        <Route path="/cart" element={<ProductCart />} />
        <Route path="/checkout/products" element={<ProductCheckout />} />
        {FRANCHISES_ENABLED && <Route path="/my-franchises" element={<MyFranchises />} />}
        <Route path="/my-product-orders" element={<ProductOrders />} />
        <Route path="/ai-tools/:toolName" element={<AiToolsDetailer />} />
        <Route path="/ai-tools" element={<AiTools />} />
        <Route path="/about" element={<About />} />
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/direct-referrals" element={<DirectReferrals />} />
        <Route path="/my-successfully-downline" element={<SuccessfulDownline />} />
        <Route path="/socialearning" element={<SocialEarning />} />
        <Route path="/video-tasks/:videoId" element={<VideoTaskDetail />} />
        <Route path="/my-services" element={<MyServices />} />
        <Route path="/earnings" element={<Earnings />} />
        <Route path="/profile" element={<Profile />} />
        <Route path="/my-team" element={<MyTeam />} />
        <Route path="/kyc" element={<KycDetailForm />} />
        <Route path="/payout" element={<Payout />} />
        <Route path="/tds-history" element={<TDSHistory />} />
        <Route path="/wallet-transactions" element={<WalletTransactions />} />
        <Route path="/affiliate-link" element={<AffiliateLink />} />
        <Route path="/leaderboard" element={<Leaderboard />} />
        <Route path="/team" element={<Team />} />
        <Route path="/contact" element={<ContactUs />} />
        <Route path="/gallery" element={<Gallery />} />
        <Route path="/nominee" element={<Nominee />} />
        <Route path="/recharge" element={<Recharge />} />
        <Route path="/recharge/mobile" element={<MobileRecharge />} />
        <Route path="/recharge/dth" element={<DTHRecharge />} />
        <Route path="/recharge/plan-confirmation" element={<PlanConfirmation />} />
        <Route path="/recharge/success" element={<RechargeSuccess />} />
      </Route>

      {/* Admin routes with their own layout */}
      <Route path="/admin" element={
        <ProtectedAdminRoute>
          <AdminLayout />
        </ProtectedAdminRoute>
      }>
        <Route index element={<AdminDashboard />} />
        <Route path="analytics" element={<AdminAnalytics />} />
        <Route path="activations" element={<AdminActivationTracker />} />
        <Route path="purchases" element={<AdminPurchaseManager />} />
        <Route path="quotes" element={<MotivationQuotes />} />
        <Route path="gallery" element={<GalleryManager />} />
        <Route path="funds" element={<AdminFundsManager />} />
        <Route path="kyc" element={<KycManager />} />
        <Route path="payments" element={<PaymentManager />} />
        <Route path="payouts" element={<PayoutManager />} />
        <Route path="user-status" element={<UserStatusManager />} />
        <Route path="user-dashboard-viewer" element={<UserDashboardViewer />} />
        <Route path="product-manager" element={<ProductManager />} />
        <Route path="category-manager" element={<CategoryManager />} />
        <Route path="ai-tools" element={<AiToolManager />} />
        <Route path="super-packages" element={<SuperPackageManager />} />
        <Route path="super-package-payments" element={<SuperPackagePaymentManager />} />
        <Route path="admin-social-tasks" element={<VideoTasks />} />
        <Route path="video-tasks" element={<VideoTasks />} />
        <Route path="service-manager" element={<ServiceManager />} />
        <Route path="coin-withdrawal-requests" element={<WithdrawalRequests />} />
        <Route path="wallet-manager" element={<WalletManager />} />
        <Route path="recharge-analysis" element={<AdminRechargeAnalysis />} />
        <Route path="dth-analysis" element={<AdminDTHAnalysis />} />
        <Route path="wallet-topup-manager" element={<AdminWalletTopUpManager />} />
        <Route path="course-content" element={<CourseContentManager />} />
        {FRANCHISES_ENABLED && <Route path="franchises" element={<AdminFranchises />} />}
        <Route path="product-orders" element={<AdminProductOrderManager />} />
        <Route path="razorpay-payments" element={<AdminRazorpayPayments />} />
      </Route>

      {/* Catch-all route for 404 */}
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
};

export default AppRouter;