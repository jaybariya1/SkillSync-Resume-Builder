import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router-dom";
import App from "./App.jsx";
import Home from "./index.jsx";
import Auth from "./auth/Auth.jsx";
import AuthCallback from "./auth/AuthCallback.jsx";
import ResetPassword from "./auth/ResetPassword.jsx";
import Dashboard from "./pages/Dashboard.jsx";
import CreateResume from "./pages/CreateResume.jsx";
import SkillGapAnalyzer from "./pages/SkillGapAnalyzer.jsx";
import SkillGapDetail from "./pages/SkillGapDetail.jsx";
import { AuthProvider } from "./context/AuthContext.jsx";
import ProtectedRoute from "./routes/ProtectedRoute.jsx";
import "./index.css";

const router = createBrowserRouter([
  {
    element: <App />,
    children: [
      { path: "/", element: <Home /> },
      { path: "/auth", element: <Auth /> },
      { path: "/auth/callback", element: <AuthCallback /> },
      { path: "/reset-password", element: <ResetPassword /> },
      {
        element: <ProtectedRoute />,
        children: [
          { path: "dashboard", element: <Dashboard /> },
          { path: "resume/new", element: <CreateResume mode="create" /> },
          { path: "resume/:id", element: <CreateResume mode="edit" /> },
          { path: "skill-gap", element: <SkillGapAnalyzer /> },
          { path: "skill-gap/:id", element: <SkillGapDetail /> },
        ],
      },
    ],
  },
]);

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>
  </StrictMode>
);
