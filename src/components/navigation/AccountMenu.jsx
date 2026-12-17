import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronDown, LayoutDashboard, LogOut, Target } from "lucide-react";
import { useAuth } from "../../context/AuthContext.jsx";
import { supabase } from "../../lib/supabaseClient.js";
import { getUserIdentity } from "../../lib/userIdentity.js";
import { Button } from "../ui/button.jsx";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../ui/dropdown-menu.jsx";
import { useToast } from "../ui/toast.jsx";
import { cn } from "@/lib/utils";

export default function AccountMenu({
  showName = false,
  signOutRedirect = "/",
  extraItems = [],
  align = "end",
  className,
}) {
  const auth = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();

  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [avatarFailedUrl, setAvatarFailedUrl] = useState("");
  const signingOutRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      signingOutRef.current = false;
    };
  }, []);

  const { displayName, email, avatarUrl, initials } = getUserIdentity(
    auth?.user,
    auth?.profile
  );
  const showAvatarImage = Boolean(avatarUrl) && avatarFailedUrl !== avatarUrl;

  const handleSignOut = async (event) => {
    event?.preventDefault?.();
    if (signingOutRef.current) return;

    signingOutRef.current = true;
    setSigningOut(true);

    try {
      const result = await supabase.auth.signOut();
      if (result?.error) {
        throw result.error;
      }
      if (!mountedRef.current) return;
      setOpen(false);
      navigate(signOutRedirect);
    } catch (err) {
      if (!mountedRef.current) return;
      toast({
        variant: "destructive",
        title: "Could not sign out",
        description: err?.message || "Please try again.",
      });
    } finally {
      signingOutRef.current = false;
      if (mountedRef.current) {
        setSigningOut(false);
      }
    }
  };

  const validExtraItems = Array.isArray(extraItems) ? extraItems.filter(Boolean) : [];

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label={showName ? undefined : `Account menu for ${displayName}`}
          data-slot="account-menu-trigger"
          className={cn(
            "group h-9 gap-2 rounded-lg px-1.5 text-foreground hover:bg-secondary",
            showName && "pr-2.5",
            className
          )}
        >
          <span
            data-slot="account-avatar"
            className="inline-flex size-7 shrink-0 items-center justify-center overflow-hidden rounded-full border border-primary/25 bg-primary-soft font-heading text-xs font-semibold text-primary-soft-foreground"
          >
            {showAvatarImage ? (
              <img
                src={avatarUrl}
                alt={displayName}
                className="size-full object-cover"
                onError={() => setAvatarFailedUrl(avatarUrl)}
              />
            ) : (
              <span aria-hidden="true">{initials}</span>
            )}
          </span>
          {showName && (
            <span className="max-w-[120px] truncate text-sm font-medium text-foreground">
              {displayName}
            </span>
          )}
          <ChevronDown
            className="size-3.5 shrink-0 text-muted-foreground transition-transform duration-150 group-data-[state=open]:rotate-180 motion-reduce:transition-none"
            aria-hidden="true"
          />
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align={align} className="w-56">
        <div className="px-2.5 py-2" data-slot="account-menu-identity">
          <p className="truncate font-heading text-sm font-semibold text-foreground">
            {displayName}
          </p>
          {email && (
            <p className="truncate text-xs text-muted-foreground">{email}</p>
          )}
        </div>

        <DropdownMenuSeparator />

        <DropdownMenuItem onSelect={() => navigate("/dashboard")}>
          <LayoutDashboard className="size-4" aria-hidden="true" />
          Dashboard
        </DropdownMenuItem>

        <DropdownMenuItem onSelect={() => navigate("/skill-gap")}>
          <Target className="size-4" aria-hidden="true" />
          Skill Gap
        </DropdownMenuItem>

        {validExtraItems.map((item) => {
          const ItemIcon = item.icon;
          return (
            <DropdownMenuItem
              key={item.key || item.label}
              variant={item.variant || "default"}
              disabled={Boolean(item.disabled)}
              onSelect={(evt) => {
                if (item.onSelect) {
                  item.onSelect(evt);
                } else if (item.to) {
                  navigate(item.to);
                }
              }}
            >
              {ItemIcon && <ItemIcon className="size-4" aria-hidden="true" />}
              {item.label}
            </DropdownMenuItem>
          );
        })}

        <DropdownMenuSeparator />

        <DropdownMenuItem
          variant="destructive"
          disabled={signingOut}
          onSelect={handleSignOut}
        >
          <LogOut className="size-4" aria-hidden="true" />
          {signingOut ? "Signing out…" : "Sign out"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
