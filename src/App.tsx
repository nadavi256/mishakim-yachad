import { useEffect } from "react";
import { HashRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { AuthProvider, useAuth } from "./auth/AuthProvider";
import { Toasts } from "./components/shell";
import { useStore, StoreProvider } from "./data/store";
import { isSupabaseConfigured } from "./lib/supabase";
import { ActivityScreen, ChatScreen } from "./screens/ActivityScreen";
import { DiscoveryScreen } from "./screens/DiscoveryScreen";
import { HomeScreen } from "./screens/HomeScreen";
import { MyActivitiesScreen } from "./screens/MyActivitiesScreen";
import {
  EditProfileScreen,
  NotificationsScreen,
  ProfileScreen,
  PublicProfileScreen,
  SavedActivitiesScreen,
  SavedPeopleScreen,
  SettingsScreen,
} from "./screens/ProfileScreen";
import { LoginScreen } from "./screens/LoginScreen";
import { OnboardingScreen } from "./screens/OnboardingScreen";
import { PublishScreen } from "./screens/PublishScreen";

function ScrollReset() {
  const location = useLocation();
  useEffect(() => {
    document.querySelector("[data-scroll]")?.scrollTo(0, 0);
  }, [location.pathname]);
  return null;
}

function AppRoutes() {
  return (
    <>
      <ScrollReset />
      <Routes>
        <Route path="/" element={<HomeScreen />} />
        <Route path="/discover" element={<DiscoveryScreen />} />
        <Route path="/my" element={<MyActivitiesScreen />} />
        <Route path="/profile" element={<ProfileScreen />} />
        <Route path="/profile/edit" element={<EditProfileScreen />} />
        <Route path="/profile/public" element={<PublicProfileScreen selfView />} />
        <Route path="/u/:id" element={<PublicProfileScreen />} />
        <Route path="/saved/people" element={<SavedPeopleScreen />} />
        <Route path="/saved/activities" element={<SavedActivitiesScreen />} />
        <Route path="/settings/:key" element={<SettingsScreen />} />
        <Route path="/notifications" element={<NotificationsScreen />} />
        <Route path="/login" element={<LoginScreen />} />
        <Route path="/onboarding" element={<OnboardingScreen />} />
        <Route path="/activity/:id" element={<ActivityScreen />} />
        <Route path="/activity/:id/chat" element={<ChatScreen />} />
        <Route path="/publish/:step" element={<PublishScreen />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}

function LiveGate() {
  const live = isSupabaseConfigured();
  const { ready, session } = useAuth();
  const { loading, loadError, state, currentUserId } = useStore();
  const location = useLocation();
  if (!live) {
    if (loading) {
      return (
        <div className="stage">
          <div className="phone"><div className="empty"><h2>טוען…</h2></div></div>
        </div>
      );
    }
    return <AppRoutes />;
  }
  if (!ready || (session && loading)) {
    return (
      <div className="stage">
        <div className="phone"><div className="empty"><h2>טוען…</h2></div></div>
      </div>
    );
  }
  if (loadError) {
    return (
      <div className="stage">
        <div className="phone"><div className="empty"><h2>לא הצלחנו לטעון את הנתונים</h2><p>{loadError}</p></div></div>
      </div>
    );
  }
  if (!session) return <LoginScreen />;
  const me = state.profiles.find((profile) => profile.user_id === currentUserId);
  if (!me || me.onboarding_complete === false) {
    if (location.pathname !== "/onboarding") return <Navigate to="/onboarding" replace />;
    return <OnboardingScreen />;
  }
  if (location.pathname === "/login") return <Navigate to="/" replace />;
  if (location.pathname === "/onboarding") return <OnboardingScreen />;
  return <AppRoutes />;
}

export default function App() {
  return (
    <AuthProvider>
      <StoreProvider>
        <HashRouter>
          <LiveGate />
          <Toasts />
        </HashRouter>
      </StoreProvider>
    </AuthProvider>
  );
}
