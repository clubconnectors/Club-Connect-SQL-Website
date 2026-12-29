import { useState, useEffect, lazy, Suspense } from 'react';
import { DarkModeProvider } from './context/DarkModeContext';
import { AuthProvider } from './context/AuthContext';
import { useAuth } from './context/AuthContext';
import { NavigationProvider, useNavigation } from './context/NavigationContext';
import { TourProvider } from './context/TourContext';
import Header from './components/Header';
import Home from './pages/Home';
import Dashboard from './pages/Dashboard';
import Events from './pages/Events';
import Announcements from './pages/Announcements';
import ClubDetail from './pages/ClubDetail';
import PostDetail from './pages/PostDetail';
import { SSEProvider } from './context/SSEContext';
import BottomNav from './components/BottomNav';
import Footer from './components/Footer';
import InstallAppModal, { PWAFloatingBanner, NotificationPromptBanner } from './components/InstallAppModal';
import { registerPushNotifications, syncStoredFcmToken } from './lib/pushNotifications';

// Code-split heavy dashboards and secondary pages for blazing fast initial page load
const MemberBoardDetail = lazy(() => import('./pages/MemberBoardDetail'));
const Notifications = lazy(() => import('./pages/Notifications'));
const UserProfile = lazy(() => import('./pages/UserProfile'));
const NotificationDetail = lazy(() => import('./pages/NotificationDetail'));
const MonthlyCalendar = lazy(() => import('./pages/MonthlyCalendar'));
const LoginPage = lazy(() => import('./pages/LoginPage'));
const SignUpPage = lazy(() => import('./pages/SignUpPage'));
const StudentDashboard = lazy(() => import('./pages/StudentDashboard'));
const EventManagement = lazy(() => import('./pages/EventManagement'));
const AdminDashboard = lazy(() => import('./pages/AdminDashboard'));
const ClubSecretaryDashboard = lazy(() => import('./pages/ClubSecretaryDashboard'));
const AdvisorDashboard = lazy(() => import('./pages/AdvisorDashboard'));
const TeacherDashboard = lazy(() => import('./pages/TeacherDashboard'));
const ResetPasswordPage = lazy(() => import('./pages/ResetPasswordPage'));
const AboutUs = lazy(() => import('./pages/AboutUs'));

const PageLoader = () => (
  <div className="min-h-[50vh] flex items-center justify-center">
    <div className="w-10 h-10 border-4 border-[#002147] border-t-transparent rounded-full animate-spin"></div>
  </div>
);

function AppContent() {
  const {
    currentPage,
    // previousPage,
    selectedClub,
    selectedMember,
    selectedEvent,
    selectedPost,
    selectedNotification,
    selectedManagementEventId,
    navigateToPage,
    navigateToClub,
    navigateToMemberBoard,
    navigateToEvent,
    navigateToPost,
    navigateToManagement,
    navigateToNotification,
    navigateBack,
    handleLogout,
    closeManagementTab,
    selectedMembership
  } = useNavigation();

  const { user, logout, isLoading, memberships } = useAuth();
  const [isInstallModalOpen, setIsInstallModalOpen] = useState(false);

  // Automatically sync / register push notification token when user logs in or mounts
  useEffect(() => {
    if (user) {
      syncStoredFcmToken();
      if ('Notification' in window && Notification.permission === 'granted') {
        registerPushNotifications();
      }
    }
  }, [user]);

  const onLogoutClick = () => handleLogout(logout);

  // Protect Dashboard Routes
  useEffect(() => {
    if (isLoading) return;

    // 1. Admin Dashboard Protection
    if (currentPage === 'adminDashboard') {
      if (!user || user.role !== 'admin') {
        console.warn('Unauthorized access attempt to admin dashboard');
        navigateToPage('home');
      }
    }

    // 2. Advisor Dashboard Protection
    if (currentPage === 'advisorDashboard') {
      const hasGlobalRole = user && user.role === 'advisor';
      const hasRoleInArray = user && user.roles?.includes('advisor');

      // Validate against FRESH memberships from AuthContext (not cached selectedMembership)
      const hasClubRole = selectedMembership && memberships.some(m =>
        m.clubId === selectedMembership.clubId &&
        m.role.toLowerCase() === 'advisor'
      );

      if (!user || (!hasGlobalRole && !hasRoleInArray && !hasClubRole)) {
        console.warn('Unauthorized access attempt to advisor dashboard. Role may have been removed.');
        navigateToPage('home');
      }
    }

    // 3. Secretary/Club Dashboard Protection
    // Used by: Club Secretary, President, Treasurer
    if (currentPage === 'clubSecretaryDashboard') {
      const allowedGlobalRoles = ['club-secretary', 'president', 'treasurer'];
      const hasGlobalRole = user && allowedGlobalRoles.includes(user.role);

      // Validate against FRESH memberships from AuthContext (not cached selectedMembership)
      // Check both ClubMember.role AND officerRole (from Club's email fields) AND boardType
      const allowedClubRoles = ['Secretary', 'President', 'Treasurer', 'secretary', 'president', 'treasurer'];
      const hasClubRole = selectedMembership && memberships.some(m =>
        m.clubId === selectedMembership.clubId &&
        (allowedClubRoles.includes(m.role) || m.officerRole || m.boardType === 'main' || m.boardType === 'executive')
      );

      if (!user || (!hasGlobalRole && !hasClubRole)) {
        console.warn('Unauthorized access attempt to club dashboard. Role may have been removed.');
        navigateToPage('home');
      }
    }

    // 4. Teacher Dashboard Protection
    if (currentPage === 'teacherDashboard') {
      const hasTeacherRole = user && (user.role === 'teacher' || user.roles?.includes('teacher'));
      if (!hasTeacherRole) {
        console.warn('Unauthorized access attempt to teacher dashboard');
        navigateToPage('home');
      }
    }

    // 4. Student Dashboard & Profile Protection
    if ((currentPage === 'studentDashboard' || currentPage === 'userProfile') && !user) {
      navigateToPage('home');
    }

  }, [currentPage, user, isLoading, navigateToPage, selectedMembership, memberships]);

  const protectedPages = ['adminDashboard', 'clubSecretaryDashboard', 'studentDashboard', 'advisorDashboard', 'teacherDashboard', 'eventManagement', 'userProfile'];
  if (isLoading && protectedPages.includes(currentPage)) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-10 h-10 border-4 border-[#002147] border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen text-slate-900 dark:text-slate-200 pb-20 md:pb-0">
      {currentPage !== 'login' && currentPage !== 'signUp' && currentPage !== 'adminLogin' && currentPage !== 'eventManagement' && currentPage !== 'resetPassword' && (
        <Header
          currentPage={currentPage}
          onNavigate={navigateToPage}
          onLogout={onLogoutClick}
          user={user}
          onOpenInstallModal={() => setIsInstallModalOpen(true)}
        />
      )}

      {/* Main Pages Landmark */}
      <main id="main-content" className="flex-1">
        <Suspense fallback={<PageLoader />}>
          {currentPage === 'home' && <Home onNavigate={navigateToPage} onNavigateToClub={navigateToClub} onNavigateToEvent={navigateToEvent} onNavigateToPost={navigateToPost} onNavigateToNotification={navigateToNotification} />}
          {currentPage === 'dashboard' && <Dashboard onNavigateToClub={navigateToClub} user={user} onSignOut={onLogoutClick} />}
      {currentPage === 'club' && selectedClub && (
        <ClubDetail
          clubId={selectedClub}
          onNavigateToPost={navigateToPost}
          onNavigateToMemberBoard={navigateToMemberBoard}
        />
      )}
      {currentPage === 'memberBoard' && selectedMember && (
        <MemberBoardDetail club={selectedMember} onBack={() => navigateToPage('club')} />
      )}
      {currentPage === 'notifications' && (
        <Notifications onBack={() => navigateToPage('home')} onNavigateToNotification={navigateToNotification} />
      )}
      {currentPage === 'userProfile' && (
        <UserProfile
          onBack={() => navigateToPage('home')}
          onNavigate={navigateToPage}
          onNavigateToPost={navigateToPost}
          onNavigateToClub={navigateToClub}
        />
      )}
      {currentPage === 'event' && selectedEvent && (
        <PostDetail postId={selectedEvent} onBack={navigateBack} onNavigateToPost={navigateToPost} user={user} onManageEvent={navigateToManagement} />
      )}
      {currentPage === 'post' && selectedPost && (
        <PostDetail postId={selectedPost} onBack={navigateBack} onNavigateToPost={navigateToPost} user={user} onManageEvent={navigateToManagement} />
      )}
      {currentPage === 'events' && (
        <Events onNavigateToPost={navigateToPost} user={user} onManageEvent={navigateToManagement} />
      )}
      {currentPage === 'announcements' && (
        <Announcements onNavigateToPost={navigateToPost} />
      )}
      {currentPage === 'calendar' && (
        <MonthlyCalendar onNavigateToPost={navigateToPost} user={user} />
      )}


      {currentPage === 'notification' && selectedNotification && (
        <NotificationDetail notification={selectedNotification as any} onBack={() => navigateToPage('home')} onNavigateToPost={navigateToPost} />
      )}

      {currentPage === 'adminDashboard' && (
        <AdminDashboard />
      )}
      {currentPage === 'clubSecretaryDashboard' && (
        <ClubSecretaryDashboard onNavigate={navigateToPage} onNavigateToPost={navigateToPost} user={user} />
      )}

      {currentPage === 'studentDashboard' && (
        <StudentDashboard onNavigate={navigateToPage} onNavigateToPost={navigateToPost} />
      )}

      {currentPage === 'advisorDashboard' && (
        <AdvisorDashboard onNavigate={navigateToPage} onNavigateToPost={navigateToPost} />
      )}

      {currentPage === 'teacherDashboard' && (
        <TeacherDashboard />
      )}

      {currentPage === 'eventManagement' && selectedManagementEventId && (
        <EventManagement eventId={selectedManagementEventId} onBack={closeManagementTab} user={user} />
      )}

      {/* Login Modal for Club Secretary, President, Treasurer, and Admin */}
      {currentPage === 'login' && (
        <LoginPage onNavigate={navigateToPage} />
      )}

      {/* Sign Up Page for Students */}
      {currentPage === 'signUp' && (
        <SignUpPage onNavigate={navigateToPage} />
      )}

      {/* Reset Password Page */}
      {currentPage === 'resetPassword' && (
        <ResetPasswordPage onNavigate={navigateToPage} />
      )}

      {/* About Us Page */}
      {currentPage === 'about' && (
        <AboutUs onNavigate={navigateToPage} onBack={navigateBack} />
      )}
        </Suspense>
      </main>

      {/* Unified Global Footer for Public & Student Pages */}
      {['home', 'dashboard', 'club', 'memberBoard', 'events', 'announcements', 'calendar', 'about'].includes(currentPage) && (
        <Footer currentPage={currentPage} onNavigate={navigateToPage} />
      )}

      {/* Mobile Bottom Navigation */}
      {currentPage !== 'login' && currentPage !== 'signUp' && currentPage !== 'adminLogin' && currentPage !== 'resetPassword' && (
        <BottomNav 
          currentPage={currentPage} 
          onNavigate={navigateToPage} 
          onOpenInstallModal={() => setIsInstallModalOpen(true)}
        />
      )}

      {/* Floating PWA Install Banner, Notification Prompt & Install Modal */}
      <NotificationPromptBanner />
      <PWAFloatingBanner onOpenModal={() => setIsInstallModalOpen(true)} />
      <InstallAppModal 
        isOpen={isInstallModalOpen} 
        onClose={() => setIsInstallModalOpen(false)} 
      />
    </div>
  );
}

function App() {
  return (
    <DarkModeProvider>
      <AuthProvider>
        <SSEProvider>
          <NavigationProvider>
            <TourProvider>
              <AppContent />
            </TourProvider>
          </NavigationProvider>
        </SSEProvider>
      </AuthProvider>
    </DarkModeProvider>
  );
}

export default App;
