import { useEffect, useId, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Menu, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "../../context/AuthContext.jsx";
import BrandLogo from "../../components/navigation/BrandLogo.jsx";
import AccountMenu from "../../components/navigation/AccountMenu.jsx";

export default function Header() {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const auth = useAuth();
  const isLoading = Boolean(auth?.loading);
  const isAuthenticated = !isLoading && Boolean(auth?.user);
  const navigate = useNavigate();
  const location = useLocation();

  const mobileNavId = useId();
  const headerRef = useRef(null);
  const mobileTriggerRef = useRef(null);
  const firstMobileLinkRef = useRef(null);

  const routeKey = `${location.pathname}${location.search}${location.hash}`;
  const prevRouteKeyRef = useRef(routeKey);

  // Close mobile menu automatically on route or hash navigation
  useEffect(() => {
    if (prevRouteKeyRef.current !== routeKey) {
      prevRouteKeyRef.current = routeKey;
      setIsMenuOpen(false);
    }
  }, [routeKey]);

  // Focus first link on open, close on Escape (restoring trigger focus) or outside click
  useEffect(() => {
    if (!isMenuOpen) return undefined;

    firstMobileLinkRef.current?.focus();

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setIsMenuOpen(false);
        mobileTriggerRef.current?.focus();
      }
    };

    const handleMouseDown = (event) => {
      if (headerRef.current && !headerRef.current.contains(event.target)) {
        setIsMenuOpen(false);
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handleMouseDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handleMouseDown);
    };
  }, [isMenuOpen]);

  const navLinkClasses =
    "rounded-md px-2 py-1 text-sm font-medium text-foreground-secondary transition-colors duration-150 motion-reduce:transition-none hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

  const mobileLinkClasses =
    "block w-full rounded-lg px-3 py-2 text-left text-sm font-medium text-foreground-secondary transition-colors duration-150 motion-reduce:transition-none hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card";

  return (
    <header
      ref={headerRef}
      data-slot="public-header"
      className="fixed top-0 z-50 w-full border-b border-border bg-card/95 backdrop-blur-sm supports-[backdrop-filter]:bg-card/85"
    >
      <div className="container mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex h-16 items-center justify-between gap-4">
          {/* Brand */}
          <BrandLogo to="/" size="md" />

          {/* Desktop Public Nav */}
          <nav
            aria-label="Main navigation"
            className="hidden md:flex items-center space-x-6"
          >
            <a href="#features" className={navLinkClasses}>
              Features
            </a>
            <a href="#how-it-works" className={navLinkClasses}>
              How It Works
            </a>
            {isAuthenticated && (
              <Link to="/dashboard" className={navLinkClasses}>
                Dashboard
              </Link>
            )}
          </nav>

          {/* Right Actions (Desktop + Single AccountMenu + Mobile Trigger) */}
          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            {isLoading ? (
              <div
                aria-busy="true"
                data-slot="header-auth-loading"
                className="flex items-center gap-2"
              >
                <span className="sr-only">Checking authentication status</span>
                <div
                  aria-hidden="true"
                  className="h-9 w-24 rounded-lg bg-muted animate-pulse motion-reduce:animate-none"
                />
              </div>
            ) : isAuthenticated ? (
              <>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => navigate("/resume/new")}
                  className="hidden md:inline-flex"
                >
                  Create Resume
                </Button>
                <AccountMenu showName={false} signOutRedirect="/" />
              </>
            ) : (
              <div className="hidden md:flex items-center gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => navigate("/auth")}
                >
                  Sign In
                </Button>
                <Button type="button" onClick={() => navigate("/auth")}>
                  Get Started
                </Button>
              </div>
            )}

            {/* Mobile Menu Toggle */}
            <Button
              ref={mobileTriggerRef}
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => setIsMenuOpen((prev) => !prev)}
              aria-label={isMenuOpen ? "Close navigation menu" : "Open navigation menu"}
              aria-expanded={isMenuOpen}
              aria-controls={mobileNavId}
              data-slot="public-header-mobile-trigger"
              className="md:hidden shrink-0"
            >
              {isMenuOpen ? (
                <X className="size-5" aria-hidden="true" />
              ) : (
                <Menu className="size-5" aria-hidden="true" />
              )}
            </Button>
          </div>
        </div>

        {/* Mobile Nav */}
        {isMenuOpen && (
          <div
            id={mobileNavId}
            data-slot="public-header-mobile-menu"
            className="border-t border-border bg-card md:hidden"
          >
            <nav
              aria-label="Mobile navigation"
              className="space-y-1 px-1 pt-2 pb-3"
            >
              <a
                ref={firstMobileLinkRef}
                href="#features"
                onClick={() => setIsMenuOpen(false)}
                className={mobileLinkClasses}
              >
                Features
              </a>
              <a
                href="#how-it-works"
                onClick={() => setIsMenuOpen(false)}
                className={mobileLinkClasses}
              >
                How It Works
              </a>
              {isAuthenticated && (
                <Link
                  to="/dashboard"
                  onClick={() => setIsMenuOpen(false)}
                  className={mobileLinkClasses}
                >
                  Dashboard
                </Link>
              )}
            </nav>

            {!isLoading && (
              <div className="space-y-2 border-t border-border px-1 pt-3 pb-4">
                {isAuthenticated ? (
                  <Button
                    type="button"
                    onClick={() => {
                      setIsMenuOpen(false);
                      navigate("/resume/new");
                    }}
                    className="w-full"
                  >
                    Create Resume
                  </Button>
                ) : (
                  <>
                    <Button
                      type="button"
                      variant="ghost"
                      className="w-full justify-start"
                      onClick={() => {
                        setIsMenuOpen(false);
                        navigate("/auth");
                      }}
                    >
                      Sign In
                    </Button>
                    <Button
                      type="button"
                      className="w-full"
                      onClick={() => {
                        setIsMenuOpen(false);
                        navigate("/auth");
                      }}
                    >
                      Get Started
                    </Button>
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </header>
  );
}
