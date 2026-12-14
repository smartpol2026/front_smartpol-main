import { useEffect, useState } from "react";
import Sidebar from "./Sidebar";
import Navbar from "./Navbar";
import useMediaQuery from "../hooks/useMediaQuery";

const DESKTOP_QUERY = "(min-width: 1024px)";

function readDesktopSidebarPref() {
  if (typeof window === "undefined") return true;
  if (!window.matchMedia(DESKTOP_QUERY).matches) return false;
  const saved = localStorage.getItem("sidebarOpen");
  return saved ? JSON.parse(saved) : true;
}

function persistDesktopSidebarPref(isOpen) {
  localStorage.setItem("sidebarOpen", JSON.stringify(isOpen));
}

export default function AppLayout({ children }) {
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  const [isSidebarOpen, setIsSidebarOpen] = useState(readDesktopSidebarPref);

  useEffect(() => {
    if (isDesktop) {
      setIsSidebarOpen(readDesktopSidebarPref());
      return;
    }
    setIsSidebarOpen(false);
  }, [isDesktop]);

  useEffect(() => {
    if (isDesktop || !isSidebarOpen) return undefined;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onKeyDown = (event) => {
      if (event.key === "Escape") setIsSidebarOpen(false);
    };

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [isDesktop, isSidebarOpen]);

  const closeSidebar = () => {
    setIsSidebarOpen(false);
    if (isDesktop) persistDesktopSidebarPref(false);
  };

  const toggleSidebar = () => {
    setIsSidebarOpen((prev) => {
      const next = !prev;
      if (isDesktop) persistDesktopSidebarPref(next);
      return next;
    });
  };

  return (
    <div className="flex h-screen h-[100dvh] bg-surface overflow-hidden">
      <Sidebar
        isOpen={isSidebarOpen}
        isDesktop={isDesktop}
        onClose={closeSidebar}
      />

      <div className="relative z-0 flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <Navbar onMenuClick={toggleSidebar} isSidebarOpen={isSidebarOpen} />
        <main className="min-h-0 flex-1 overflow-auto p-4 sm:p-6 lg:p-8">
          {children}
        </main>
      </div>
    </div>
  );
}
