import React, { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  Bell,
  FolderKanban,
  Home,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Shield,
  Users,
  X,
  Award,
  Settings,
  User,
} from 'lucide-react';
import { useAuth } from '../client/AuthContext';
import { DevGuildAssistant } from './DevGuildAssistant';
import { Avatar } from './ui';

export const DEVBUILD_LOGO_URL = '/assets/devbuild-logo.png';

export function BrandLogo({ to = '/' }: { to?: string }) {
  return (
    <Link
      to={to}
      className="inline-flex items-center gap-2.5 text-lg font-bold tracking-tight text-[#111318] whitespace-nowrap shrink-0"
    >
      <img
        src={DEVBUILD_LOGO_URL}
        alt="DEVBUILD logo"
        width={32}
        height={32}
        decoding="async"
        fetchPriority="high"
        className="h-8 w-8 object-contain shrink-0"
      />
      <span>DEVBUILD</span>
    </Link>
  );
}

export function PublicLayout({ children }: { children: React.ReactNode }) {
  const { user, config } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const banner = config?.settings?.announcement_banner;

  const ctaTarget =
    user?.accountState === 'active'
      ? '/app/dashboard'
      : user
        ? '/onboarding'
        : '/auth/sign-in';
  const ctaLabel =
    user?.accountState === 'active'
      ? 'Open Workspace'
      : user
        ? 'Complete Onboarding'
        : 'Join DEVBUILD';

  return (
    <div className="min-h-screen flex flex-col bg-[#FFFFFF] text-[#0F141C]">
      {banner && (
        <div className="bg-[#1652C8] text-white text-xs sm:text-sm py-2 px-4 text-center font-medium">
          {banner}
        </div>
      )}

      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-40 glass-surface border-b border-[#E4E7EC]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <BrandLogo to="/" />

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#697386]">
            <NavLink
              to="/"
              end
              className={({ isActive }) =>
                `hover:text-[#111318] transition-colors whitespace-nowrap shrink-0 ${
                  isActive ? 'text-[#111318] font-semibold' : ''
                }`
              }
            >
              Home
            </NavLink>
            <NavLink
              to="/about"
              className={({ isActive }) =>
                `hover:text-[#111318] transition-colors whitespace-nowrap shrink-0 ${
                  isActive ? 'text-[#111318] font-semibold' : ''
                }`
              }
            >
              About
            </NavLink>
            <NavLink
              to="/showcase"
              className={({ isActive }) =>
                `hover:text-[#111318] transition-colors whitespace-nowrap shrink-0 ${
                  isActive ? 'text-[#111318] font-semibold' : ''
                }`
              }
            >
              Showcase
            </NavLink>
            <NavLink
              to="/community-guidelines"
              className={({ isActive }) =>
                `hover:text-[#111318] transition-colors whitespace-nowrap shrink-0 ${
                  isActive ? 'text-[#111318] font-semibold' : ''
                }`
              }
            >
              Guidelines
            </NavLink>
            <NavLink
              to="/auth/sign-in"
              className={({ isActive }) =>
                `hover:text-[#111318] transition-colors whitespace-nowrap shrink-0 ${
                  isActive ? 'text-[#111318] font-semibold' : ''
                }`
              }
            >
              Sign In
            </NavLink>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <Link
              to={ctaTarget}
              className="hidden sm:inline-flex items-center justify-center px-4 py-2 text-sm font-semibold text-white bg-[#1652C8] hover:bg-[#103FA0] rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {ctaLabel}
            </Link>
            <button
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              className="md:hidden inline-flex items-center justify-center min-h-11 min-w-11 rounded-lg text-[#111318] hover:bg-[#F5F7FA]"
              aria-label="Toggle navigation menu"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <div className="md:hidden border-t border-[#E5E7EB] bg-white px-4 py-4 space-y-3">
            <Link
              to="/"
              onClick={() => setMobileOpen(false)}
              className="block py-3 text-sm font-medium text-[#111318]"
            >
              Home
            </Link>
            <Link
              to="/about"
              onClick={() => setMobileOpen(false)}
              className="block py-3 text-sm font-medium text-[#111318]"
            >
              About
            </Link>
            <Link
              to="/showcase"
              onClick={() => setMobileOpen(false)}
              className="block py-3 text-sm font-medium text-[#111318]"
            >
              Showcase
            </Link>
            <Link
              to="/community-guidelines"
              onClick={() => setMobileOpen(false)}
              className="block py-3 text-sm font-medium text-[#111318]"
            >
              Community Guidelines
            </Link>
            <Link
              to="/auth/sign-in"
              onClick={() => setMobileOpen(false)}
              className="block py-3 text-sm font-medium text-[#111318]"
            >
              Sign In
            </Link>
            <Link
              to={ctaTarget}
              onClick={() => setMobileOpen(false)}
              className="block text-center py-2.5 px-4 text-sm font-semibold text-white bg-[#1652C8] hover:bg-[#103FA0] rounded-lg"
            >
              {ctaLabel}
            </Link>
          </div>
        )}
      </header>

      <main className="flex-1">{children}</main>

      <footer className="bg-[#F4F6F9] border-t border-[#E4E7EC]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-14">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-10">
            <div className="md:col-span-2">
              <BrandLogo to="/" />
              <p className="mt-3 text-sm text-[#5B6472] max-w-md leading-relaxed">
                Build together. Learn together. Ship real products. An independent collaborative ecosystem where
                developers, designers, product builders, and strategists form teams and deliver real software.
              </p>
            </div>
            <div>
              <h4 className="text-sm font-semibold text-[#111318] mb-3">Platform</h4>
              <ul className="space-y-2 text-sm text-[#697386]">
                <li>
                  <Link to="/about" className="hover:text-[#111318]">
                    About DEVBUILD
                  </Link>
                </li>
                <li>
                  <Link to="/showcase" className="hover:text-[#111318]">
                    Project Showcase
                  </Link>
                </li>
                <li>
                  <Link to="/auth/sign-in" className="hover:text-[#111318]">
                    Member Sign In
                  </Link>
                </li>
              </ul>
            </div>
            <div>
              <h4 className="text-sm font-semibold text-[#111318] mb-3">Governance</h4>
              <ul className="space-y-2 text-sm text-[#697386]">
                <li>
                  <Link to="/terms" className="hover:text-[#111318]">
                    Terms of Service
                  </Link>
                </li>
                <li>
                  <Link to="/privacy" className="hover:text-[#111318]">
                    Privacy Policy
                  </Link>
                </li>
                <li>
                  <Link to="/community-guidelines" className="hover:text-[#111318]">
                    Community Guidelines
                  </Link>
                </li>
              </ul>
            </div>
          </div>
          <div className="mt-10 pt-6 border-t border-[#E4E7EC] flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#5B6472] text-center sm:text-left">
            <span>© {new Date().getFullYear()} DEVBUILD. All rights reserved.</span>
            <span>Built by Comr. Divine Ezimchukwu</span>
          </div>
        </div>
      </footer>
      <DevGuildAssistant />
    </div>
  );
}

const memberNavItems = [
  { to: '/app/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/app/projects', label: 'Projects', icon: FolderKanban },
  { to: '/app/developers', label: 'Discover Members', icon: Users },
  { to: '/app/messages', label: 'Messages', icon: MessageSquare },
  { to: '/app/showcase', label: 'Showcase', icon: Award },
];

export function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, config, unreadNotifications, signOut } = useAuth();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const isStaff = user && ['moderator', 'admin', 'super_admin'].includes(user.role);
  const maintenanceMode = config?.settings?.maintenance_mode === 'true';
  const banner = config?.settings?.announcement_banner;

  const handleSignOut = async () => {
    await signOut();
    navigate('/');
  };

  if (maintenanceMode && !isStaff) {
    return (
      <div className="min-h-screen bg-[#F5F7FA] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-[#E5E7EB] rounded-xl p-8 text-center">
          <h1 className="text-xl font-bold text-[#111318]">Scheduled Platform Maintenance</h1>
          <p className="mt-2 text-sm text-[#697386]">
            DEVBUILD is temporarily undergoing scheduled maintenance. Please check back shortly.
          </p>
          <button
            type="button"
            onClick={handleSignOut}
            className="mt-6 px-4 py-2 text-sm font-medium text-[#111318] bg-[#F5F7FA] hover:bg-[#E5E7EB] rounded-lg"
          >
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F5F7FA] text-[#111318] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-[#FFFFFF] border-r border-[#E5E7EB]">
        <div className="h-16 px-5 flex items-center border-b border-[#E5E7EB]">
          <BrandLogo to="/app/dashboard" />
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {memberNavItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-[#1877F2]/10 text-[#1877F2]'
                      : 'text-[#697386] hover:text-[#111318] hover:bg-[#F5F7FA]'
                  }`
                }
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[#E5E7EB] space-y-1">
          <Link
            to="/"
            className="flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium text-[#697386] hover:text-[#111318] hover:bg-[#F5F7FA] transition-colors"
          >
            <Home className="w-4 h-4 shrink-0" />
            <span>Home</span>
          </Link>
          {isStaff && (
            <Link
              to={user?.role === 'super_admin' ? '/admin/super' : '/admin'}
              className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-semibold text-[#F27A21] bg-[#F27A21]/8 hover:bg-[#F27A21]/14 transition-colors"
            >
              <Shield className="w-4 h-4 shrink-0" />
              <span>Admin Dashboard</span>
            </Link>
          )}
          <NavLink
            to="/app/profile"
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                isActive ? 'bg-[#1877F2]/10 text-[#1877F2]' : 'text-[#697386] hover:text-[#111318] hover:bg-[#F5F7FA]'
              }`
            }
          >
            <User className="w-4 h-4 shrink-0" />
            <span>My Profile</span>
          </NavLink>
          <NavLink
            to="/app/settings"
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                isActive ? 'bg-[#1877F2]/10 text-[#1877F2]' : 'text-[#697386] hover:text-[#111318] hover:bg-[#F5F7FA]'
              }`
            }
          >
            <Settings className="w-4 h-4 shrink-0" />
            <span>Settings</span>
          </NavLink>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {banner && (
          <div className="bg-[#1877F2] text-white text-xs py-1.5 px-4 text-center font-medium">{banner}</div>
        )}

        <header className="sticky top-0 z-30 h-16 bg-white/85 backdrop-blur-md border-b border-[#E5E7EB] px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg text-[#111318] hover:bg-[#F5F7FA]"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="lg:hidden">
              <BrandLogo to="/app/dashboard" />
            </div>
          </div>

          <div className="flex items-center gap-3 ml-auto">
            <Link
              to="/app/projects/create"
              className="hidden sm:inline-flex items-center px-3.5 py-2 text-xs font-semibold text-white bg-[#1877F2] hover:bg-[#1464CC] rounded-lg transition-colors whitespace-nowrap"
            >
              New Project
            </Link>

            <Link
              to="/app/notifications"
              className="relative p-2 rounded-lg text-[#697386] hover:text-[#111318] hover:bg-[#F5F7FA] transition-colors"
              aria-label="Notifications"
            >
              <Bell className="w-5 h-5" />
              {unreadNotifications > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#F27A21] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {unreadNotifications > 99 ? '99+' : unreadNotifications}
                </span>
              )}
            </Link>

            <Link
              to="/app/profile"
              className="flex items-center gap-2.5 pl-2 pr-3 py-1.5 rounded-lg hover:bg-[#F5F7FA] transition-colors"
            >
              <Avatar
                src={user?.profile?.avatarUrl}
                name={user?.profile?.displayName || user?.email || 'Member'}
                size="sm"
              />
              <span className="hidden sm:inline text-sm font-medium text-[#111318] max-w-[140px] truncate">
                {user?.profile?.displayName || 'Member'}
              </span>
            </Link>

            <button
              type="button"
              onClick={handleSignOut}
              className="p-2 rounded-lg text-[#697386] hover:text-[#DC2626] hover:bg-[#FEF2F2] transition-colors"
              title="Sign Out"
              aria-label="Sign Out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">{children}</main>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-[#111318]/40" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative w-72 max-w-[85vw] bg-white h-full border-r border-[#E5E7EB] flex flex-col z-10">
            <div className="h-16 px-4 flex items-center justify-between border-b border-[#E5E7EB]">
              <BrandLogo to="/app/dashboard" />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 text-[#697386]"
                aria-label="Close menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {memberNavItems.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={() => setMobileMenuOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium ${
                        isActive ? 'bg-[#1877F2]/10 text-[#1877F2]' : 'text-[#697386] hover:bg-[#F5F7FA]'
                      }`
                    }
                  >
                    <Icon className="w-4 h-4" />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
              <div className="pt-3 mt-3 border-t border-[#E5E7EB] space-y-1">
                <Link
                  to="/app/projects/create"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-semibold text-white bg-[#1652C8] hover:bg-[#103FA0] mb-2"
                >
                  <FolderKanban className="w-4 h-4" />
                  <span>New Project</span>
                </Link>
                <Link
                  to="/"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-[#697386]"
                >
                  <Home className="w-4 h-4" />
                  <span>Home</span>
                </Link>
                {isStaff && (
                  <Link
                    to={user?.role === 'super_admin' ? '/admin/super' : '/admin'}
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-semibold text-[#F27A21]"
                  >
                    <Shield className="w-4 h-4" />
                    <span>Admin Dashboard</span>
                  </Link>
                )}
                <Link
                  to="/app/profile"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-[#697386]"
                >
                  <User className="w-4 h-4" />
                  <span>My Profile</span>
                </Link>
                <Link
                  to="/app/settings"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-[#697386]"
                >
                  <Settings className="w-4 h-4" />
                  <span>Settings</span>
                </Link>
              </div>
            </nav>
          </div>
        </div>
      )}
    </div>
  );
}

const adminNavItems = [
  { to: '/admin', label: 'Overview', end: true },
  { to: '/admin/users', label: 'Users' },
  { to: '/admin/projects', label: 'Projects' },
  { to: '/admin/discussions', label: 'Discussions' },
  { to: '/admin/moderation', label: 'Moderation' },
  { to: '/admin/reports', label: 'Reports' },
  { to: '/admin/skills', label: 'Skills Directory' },
  { to: '/admin/institutions', label: 'Institutions' },
  { to: '/admin/programmes', label: 'Programmes' },
  { to: '/admin/showcase', label: 'Showcase' },
  { to: '/admin/analytics', label: 'Analytics' },
  { to: '/admin/knowledge', label: 'Knowledge Base' },
  { to: '/admin/roles', label: 'Roles' },
  { to: '/admin/audit-logs', label: 'Audit Logs' },
  { to: '/admin/settings', label: 'Platform Settings' },
];

export function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const visibleAdminNavItems = user?.role === 'super_admin'
    ? [{ to: '/admin/super', label: 'Super Admin Home' }, ...adminNavItems]
    : adminNavItems;

  return (
    <div className="min-h-screen bg-[#F5F7FA] text-[#111318] flex">
      {/* Separate Administrative Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-[#111318] text-white">
        <div className="h-16 px-5 flex items-center justify-between border-b border-white/10">
          <Link to="/admin" className="text-base font-bold tracking-tight text-white">
            DEVBUILD Admin
          </Link>
          <span className="text-[11px] font-medium text-[#F27A21] uppercase tracking-wider">
            {user?.role.replace('_', ' ')}
          </span>
        </div>
        <nav className="flex-1 px-3 py-4 space-y-0.5 overflow-y-auto">
          {visibleAdminNavItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `block px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                  isActive ? 'bg-[#1877F2] text-white' : 'text-white/70 hover:text-white hover:bg-white/10'
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="p-3 border-t border-white/10 space-y-1">
          <Link
            to="/"
            className="block px-3 py-2 rounded-lg text-sm font-medium text-white/70 hover:text-white hover:bg-white/10"
          >
            Home
          </Link>
          <Link
            to="/app/dashboard"
            className="block px-3 py-2 rounded-lg text-sm font-medium text-white/80 hover:text-white hover:bg-white/10"
          >
            Back to Member App
          </Link>
          <button
            type="button"
            onClick={async () => {
              await signOut();
              navigate('/');
            }}
            className="w-full text-left px-3 py-2 rounded-lg text-sm font-medium text-red-300 hover:bg-white/10"
          >
            Sign Out
          </button>
        </div>
      </aside>

      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-16 bg-white border-b border-[#E5E7EB] px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg text-[#111318] hover:bg-[#F5F7FA] shrink-0"
              aria-label="Open admin menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="text-sm font-semibold text-[#111318] truncate">
              Platform Governance &amp; Administration
            </span>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <Link
              to="/app/dashboard"
              className="text-xs font-medium text-[#1877F2] hover:underline whitespace-nowrap"
            >
              Member View
            </Link>
            <Avatar src={user?.profile?.avatarUrl} name={user?.profile?.displayName || 'Admin'} size="sm" />
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">{children}</main>
      </div>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-[#111318]/40" onClick={() => setMobileOpen(false)} />
          <div className="relative w-64 max-w-[85vw] bg-[#111318] text-white h-full flex flex-col z-10">
            <div className="h-16 px-4 flex items-center justify-between border-b border-white/10">
              <span className="font-bold">DEVBUILD Admin</span>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close admin menu"
                className="p-2 text-white/70 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {visibleAdminNavItems.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    `block px-3 py-2 rounded-lg text-sm font-medium ${
                      isActive ? 'bg-[#1877F2] text-white' : 'text-white/75 hover:bg-white/10'
                    }`
                  }
                >
                  {item.label}
                </NavLink>
              ))}
              <div className="mt-4 pt-3 border-t border-white/10 space-y-1">
                <Link
                  to="/"
                  onClick={() => setMobileOpen(false)}
                  className="block px-3 py-2 rounded-lg text-sm font-medium text-white/70 hover:text-white hover:bg-white/10"
                >
                  Home
                </Link>
                <Link
                  to="/app/dashboard"
                  onClick={() => setMobileOpen(false)}
                  className="block px-3 py-2 rounded-lg text-sm font-medium text-white/80 hover:text-white hover:bg-white/10"
                >
                  Back to Member App
                </Link>
                <button
                  type="button"
                  onClick={async () => {
                    setMobileOpen(false);
                    await signOut();
                    navigate('/');
                  }}
                  className="w-full text-left px-3 py-2 rounded-lg text-sm font-medium text-red-300 hover:bg-white/10"
                >
                  Sign Out
                </button>
              </div>
            </nav>
          </div>
        </div>
      )}
    </div>
  );
}
