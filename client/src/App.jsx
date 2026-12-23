import { useRef } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AnimatePresence, motion, useIsPresent } from 'framer-motion';
import { useAuth } from './lib/auth.jsx';
import { homePath } from './lib/modules.js';
import Layout from './components/Layout.jsx';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Attendance from './pages/Attendance.jsx';
import Recruitment from './pages/Recruitment.jsx';
import Payroll from './pages/Payroll.jsx';
import Training from './pages/Training.jsx';
import Profiles from './pages/Profiles.jsx';
import ProfileDetail from './pages/ProfileDetail.jsx';
import Accounts from './pages/Accounts.jsx';
import Reports from './pages/Reports.jsx';
import Requests from './pages/Requests.jsx';
import MyArea from './pages/MyArea.jsx';
import Help from './pages/Help.jsx';

/** Route guard: the module must be in the user's server-issued module list. */
function Guard({ module, children }) {
  const { user, can } = useAuth();
  const location = useLocation();
  if (!user) return <Navigate to="/dang-nhap" replace state={{ from: location.pathname }} />;
  if (module && !can(module)) return <Navigate to={homePath(user)} replace />;
  return children;
}

export default function App() {
  const { ready } = useAuth();
  const location = useLocation();
  if (!ready) return <div className="login"><div className="skeleton" style={{ width: 320, height: 40 }} /></div>;

  const inApp = location.pathname !== '/dang-nhap';
  return (
    <AnimatePresence mode="wait">
      <motion.div key={inApp ? 'app' : 'login'} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, scale: 0.985 }}
        transition={{ duration: 0.3 }} style={{ height: '100%' }}>
        <AppRoutes />
      </motion.div>
    </AnimatePresence>
  );
}

/** Routes rendered against a location frozen while this screen animates out. */
function AppRoutes() {
  const { user } = useAuth();
  const live = useLocation();
  const present = useIsPresent();
  const last = useRef(live);
  if (present) last.current = live;
  const location = last.current;
  return (
        <Routes location={location}>
          <Route path="/dang-nhap" element={user ? <Navigate to={homePath(user)} replace /> : <Login />} />
          <Route element={<Guard><Layout /></Guard>}>
            <Route path="/tong-quan" element={<Guard module="dashboard"><Dashboard /></Guard>} />
            <Route path="/cham-cong" element={<Guard module="attendance"><Attendance /></Guard>} />
            <Route path="/tuyen-dung" element={<Guard module="recruitment"><Recruitment /></Guard>} />
            <Route path="/luong" element={<Guard module="payroll"><Payroll /></Guard>} />
            <Route path="/dao-tao" element={<Guard module="training"><Training /></Guard>} />
            <Route path="/ho-so" element={<Guard module="profiles"><Profiles /></Guard>} />
            <Route path="/ho-so/:id" element={<Guard module="profiles"><ProfileDetail /></Guard>} />
            <Route path="/huong-dan" element={<Help />} />
            <Route path="/don-tu" element={<Guard module="requests"><Requests /></Guard>} />
            <Route path="/ca-nhan" element={<Guard module="me"><MyArea /></Guard>} />
            <Route path="/bao-cao" element={<Guard module="reports"><Reports /></Guard>} />
            <Route path="/tai-khoan" element={<Guard module="accounts"><Accounts /></Guard>} />
          </Route>
          <Route path="*" element={<Navigate to={user ? homePath(user) : '/dang-nhap'} replace />} />
        </Routes>
  );
}
