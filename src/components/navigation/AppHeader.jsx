import React, { useEffect, useId, useRef, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { LayoutDashboard, Menu, Target, X } from "lucide-react";
import BrandLogo from "./BrandLogo.jsx";
import AccountMenu from "./AccountMenu.jsx";
import { Button } from "../ui/button.jsx";
import { cn } from "@/lib/utils";

const PRIMARY_NAV_ITEMS = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard, end: true },
  { to: "/skill-gap", label: "Skill Gap", icon: Target, end: false },
];

function navLinkClassName({ isActive }) {
  return cn(
    "inline-flex items-center gap-2 rounded-lg px-3 py-1.5 font-sans text-sm font-medium whitespace-nowrap",
    "transition-colors duration-150 motion-reduce:transition-none",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card",
    isActive
      ? "bg-primary-soft text-primary-soft-foreground font-semibold"
      : "text-foreground-secondary hover:bg-secondary hover:text-foreground"
  );
}

export default function AppHeader({
  centerSlot,
  actions,
  subHeader,
  className,
}) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const mobileNavId = useId();
  const headerRef = useRef(null);
  const mobileTriggerRef = useRef(null);
  const firstMobileLinkRef = useRef(null);

  const location = useLocation();
  const routeKey = `${location.pathname}${location.search}`;
  const prevRouteKeyRef = useRef(routeKey);

  // Close the mobile navigation panel automatically after route changes
  useEffect(() => {
    if (prevRouteKeyRef.current !== routeKey) {
      prevRouteKeyRef.current = routeKey;
      setMobileMenuOpen(false);
    }
  }, [routeKey]);

  // Focus first mobile link when opened, and handle Escape / outside clicks while open
  useEffect(() => {
    if (!mobileMenuOpen) return undefined;

    firstMobileLinkRef.current?.focus();

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setMobileMenuOpen(false);
        mobileTriggerRef.current?.focus();
      }
    };

    const handleMouseDown = (event) => {
      if (headerRef.current && !headerRef.current.contains(event.target)) {
        setMobileMenuOpen(false);
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handleMouseDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handleMouseDown);
    };
  }, [mobileMenuOpen]);

  return (
    <header
      ref={headerRef}
      data-slot="app-header"
      className={cn(
        "sticky top-0 z-40 w-full border-b border-border bg-card/95 backdrop-blur-sm supports-[backdrop-filter]:bg-card/85",
        className
      )}
    >
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-3 px-4 sm:px-6">
        {/* Left: Mobile trigger, Brand, Primary Desktop Nav */}
        <div className="flex min-w-0 shrink-0 items-center gap-2.5 md:gap-5">
          <Button
            ref={mobileTriggerRef}
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={mobileMenuOpen}
            aria-controls={mobileNavId}
            data-slot="app-header-mobile-trigger"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="shrink-0 md:hidden"
          >
            {mobileMenuOpen ? (
              <X className="size-4" aria-hidden="true" />
            ) : (
              <Menu className="size-4" aria-hidden="true" />
            )}
          </Button>

          <BrandLogo size="sm" />

          <nav
            aria-label="Primary navigation"
            className="hidden items-center gap-1 md:flex"
          >
            {PRIMARY_NAV_ITEMS.map((item) => {
              const ItemIcon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={navLinkClassName}
                >
                  <ItemIcon className="size-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </nav>
        </div>

        {/* Center: Optional workspace slot */}
        {centerSlot && (
          <div
            data-slot="app-header-center"
            className="hidden min-w-0 flex-1 items-center justify-center md:flex"
          >
            {centerSlot}
          </div>
        )}

        {/* Right: Optional page actions + AccountMenu */}
        <div className="ml-auto flex shrink-0 items-center gap-2">
          {actions && (
            <div
              data-slot="app-header-actions"
              className="flex items-center gap-2"
            >
              {actions}
            </div>
          )}
          <AccountMenu />
        </div>
      </div>

      {/* Collapsible mobile navigation panel */}
      {mobileMenuOpen && (
        <div
          id={mobileNavId}
          data-slot="app-header-mobile-menu"
          className="border-t border-border bg-card md:hidden"
        >
          <nav
            aria-label="Mobile navigation"
            className="mx-auto flex max-w-7xl flex-col gap-1 px-4 py-3 sm:px-6"
          >
            {PRIMARY_NAV_ITEMS.map((item, index) => {
              const ItemIcon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  ref={index === 0 ? firstMobileLinkRef : undefined}
                  to={item.to}
                  end={item.end}
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    cn(
                      navLinkClassName({ isActive }),
                      "w-full justify-start py-2"
                    )
                  }
                >
                  <ItemIcon className="size-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </nav>
        </div>
      )}

      {/* Optional secondary header row */}
      {subHeader && (
        <div
          data-slot="app-header-subheader"
          className="border-t border-border/80 bg-card"
        >
          <div className="mx-auto max-w-7xl px-4 py-2 sm:px-6">
            {subHeader}
          </div>
        </div>
      )}
    </header>
  );
}
