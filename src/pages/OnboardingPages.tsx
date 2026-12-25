import React, { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Check, Search, Upload } from 'lucide-react';
import { useAuth } from '../client/AuthContext';
import { ApiError, apiFetch, fileToBase64Image } from '../client/api';
import { Avatar, ErrorBanner, SuccessBanner } from '../components/ui';
import { BrandLogo } from '../components/Layouts';
import {
  AVAILABILITY_OPTIONS,
  COLLABORATION_ARRANGEMENTS,
  CURRENT_POLICY_VERSIONS,
  EXPERIENCE_LEVELS,
  PROJECT_CATEGORIES,
  type AuthenticatedUser,
  type Institution,
  type Programme,
  type SkillCategory,
  type SkillExperienceType,
  type SkillItem,
  type SkillProficiency,
} from '../shared/types';
import { OTHER_INSTITUTION_VALUE } from '../shared/nigerianInstitutions';

function isSessionError(err: unknown): boolean {
  return (
    err instanceof ApiError &&
    (err.status === 401 || err.code === 'SESSION_EXPIRED' || err.code === 'AUTH_REQUIRED')
  );
}

function OnboardingErrorNotice({
  message,
  showSignInAgain,
  onDismiss,
}: {
  message: string | null;
  showSignInAgain: boolean;
  onDismiss: () => void;
}) {
  const { signOut } = useAuth();
  const navigate = useNavigate();
  if (!message) return null;

  return (
    <div className="space-y-2.5">
      <ErrorBanner message={message} onDismiss={onDismiss} />
      {showSignInAgain && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={async () => {
              await signOut();
              navigate('/auth/sign-in', { replace: true });
            }}
            className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#1877F2] hover:bg-[#1464CC] rounded-lg"
          >
            Sign In Again
          </button>
        </div>
      )}
    </div>
  );
}

function OnboardingShell({
  step,
  title,
  subtitle,
  children,
}: {
  step: number;
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const steps = ['Personal Info', 'Background', 'Skills & Links', 'Collaboration', 'Complete'];

  if (user?.accountState === 'active') {
    return <Navigate to="/app/dashboard" replace />;
  }
  if (user?.accountState === 'suspended' || user?.accountState === 'deactivated') {
    return (
      <div className="min-h-screen bg-[#F5F7FA] flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white border border-[#E5E7EB] rounded-2xl p-8 text-center shadow-xs">
          <ErrorBanner
            message={
              user.accountState === 'suspended'
                ? 'Your DEVBUILD account is currently suspended. Onboarding and community access are disabled.'
                : 'Your DEVBUILD account has been deactivated. Contact platform administrators to restore access.'
            }
          />
          <button
            type="button"
            onClick={async () => {
              await signOut();
              navigate('/auth/sign-in', { replace: true });
            }}
            className="mt-5 px-4 py-2 text-xs font-semibold text-[#111318] bg-[#F5F7FA] border border-[#E5E7EB] hover:bg-[#E5E7EB] rounded-lg"
          >
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F5F7FA] flex flex-col">
      <header className="bg-white border-b border-[#E5E7EB] h-16 px-4 sm:px-6 flex items-center justify-between">
        <BrandLogo to="/" />
        <div className="flex items-center gap-4">
          <span className="text-xs text-[#697386] hidden sm:inline">{user?.email}</span>
          <button
            type="button"
            onClick={async () => {
              await signOut();
              navigate('/');
            }}
            className="text-xs font-medium text-[#697386] hover:text-[#111318]"
          >
            Sign Out
          </button>
        </div>
      </header>

      <div className="max-w-3xl w-full mx-auto px-4 py-8 sm:py-10 flex-1">
        {/* Progress Steps */}
        <div className="mb-8">
          <div className="flex items-center justify-between gap-2 overflow-x-auto pb-2">
            {steps.map((label, idx) => {
              const sNum = idx + 1;
              const isCurrent = sNum === step;
              const isDone = sNum < step;
              return (
                <div key={label} className="flex items-center gap-2 shrink-0">
                  <div
                    className={`w-7 h-7 rounded-full text-xs font-bold flex items-center justify-center tabular-nums ${
                      isCurrent
                        ? 'bg-[#1877F2] text-white'
                        : isDone
                          ? 'bg-[#1877F2]/15 text-[#1877F2]'
                          : 'bg-white border border-[#E5E7EB] text-[#697386]'
                    }`}
                  >
                    {isDone ? <Check className="w-3.5 h-3.5" /> : sNum}
                  </div>
                  <span
                    className={`text-xs font-semibold whitespace-nowrap ${
                      isCurrent ? 'text-[#111318]' : 'text-[#697386]'
                    }`}
                  >
                    {label}
                  </span>
                  {idx < steps.length - 1 && <div className="w-6 h-px bg-[#E5E7EB] hidden sm:block" />}
                </div>
              );
            })}
          </div>
        </div>

        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-6 sm:p-8 shadow-xs">
          <h1 className="text-2xl font-bold text-[#111318]">{title}</h1>
          <p className="mt-1.5 text-sm text-[#697386]">{subtitle}</p>
          <div className="mt-6">{children}</div>
        </div>
      </div>
    </div>
  );
}

export function OnboardingRouter() {
  const { user } = useAuth();
  if (!user) return <Navigate to="/auth/sign-in" replace />;
  if (user.accountState === 'active') return <Navigate to="/app/dashboard" replace />;
  const step = user.onboardingStep || 1;
  if (step <= 1) return <Navigate to="/onboarding/personal" replace />;
  if (step === 2) return <Navigate to="/onboarding/academic" replace />;
  if (step === 3) return <Navigate to="/onboarding/skills" replace />;
  if (step === 4) return <Navigate to="/onboarding/collaboration" replace />;
  return <Navigate to="/onboarding/complete" replace />;
}

export function OnboardingPersonalPage() {
  const { user, setUser } = useAuth();
  const navigate = useNavigate();
  const p = user?.profile;
  const [fullName, setFullName] = useState(p?.fullName || '');
  const [displayName, setDisplayName] = useState(p?.displayName || '');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(p?.avatarUrl || null);
  const [country, setCountry] = useState(p?.country || '');
  const [city, setCity] = useState(p?.city || '');
  const [bio, setBio] = useState(p?.bio || '');
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [authExpired, setAuthExpired] = useState(false);
  const submittingRef = useRef(false);

  // Fill empty fields if profile hydrates asynchronously after initial mount
  useEffect(() => {
    if (!p) return;
    setFullName((prev) => prev || p.fullName || '');
    setDisplayName((prev) => prev || p.displayName || '');
    setAvatarUrl((prev) => prev || p.avatarUrl || null);
    setCountry((prev) => prev || p.country || '');
    setCity((prev) => prev || p.city || '');
    setBio((prev) => prev || p.bio || '');
  }, [p]);

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.currentTarget.value = '';
    if (!file) return;
    setError(null);
    setAuthExpired(false);
    setUploading(true);
    try {
      const payload = await fileToBase64Image(file);
      const res = await apiFetch<{ url: string }>('/api/uploads/image', {
        method: 'POST',
        body: JSON.stringify({ ...payload, purpose: 'avatar' }),
      });
      if (avatarUrl && avatarUrl !== p?.avatarUrl && avatarUrl.startsWith('/api/storage/avatar/')) {
        void apiFetch('/api/uploads/avatar', { method: 'DELETE', body: JSON.stringify({ url: avatarUrl }) }).catch(() => {});
      }
      setAvatarUrl(res.url);
    } catch (err) {
      setAuthExpired(isSessionError(err));
      setError(err instanceof Error ? err.message : 'Failed to upload photo.');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    setError(null);
    setAuthExpired(false);

    if (bio.trim().length < 10) {
      setError('Professional biography must be at least 10 characters.');
      return;
    }

    submittingRef.current = true;
    setSaving(true);
    try {
      const res = await apiFetch<{ user: AuthenticatedUser }>('/api/onboarding/personal', {
        method: 'POST',
        body: JSON.stringify({
          fullName: fullName.trim(),
          displayName: displayName.trim(),
          avatarUrl,
          country: country.trim(),
          city: city.trim(),
          bio: bio.trim(),
        }),
      });
      setUser(res.user);
      navigate('/onboarding/academic');
    } catch (err) {
      const expired = isSessionError(err);
      setAuthExpired(expired);
      setError(
        expired
          ? err instanceof Error
            ? err.message
            : 'Your session has expired. Please sign in again.'
          : err instanceof Error
            ? err.message
            : 'Could not save personal details.',
      );
    } finally {
      submittingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <OnboardingShell
      step={1}
      title="Personal Identity"
      subtitle="Tell fellow developers who you are and where you collaborate from."
    >
      <OnboardingErrorNotice
        message={error}
        showSignInAgain={authExpired}
        onDismiss={() => {
          setError(null);
          setAuthExpired(false);
        }}
      />
      <form onSubmit={handleSubmit} className="mt-4 space-y-5">
        <div className="flex flex-wrap items-center gap-5">
          <Avatar src={avatarUrl} name={displayName || fullName || 'Developer'} size="lg" />
          <div>
            <label className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-[#111318] bg-[#F5F7FA] border border-[#E5E7EB] hover:bg-[#E5E7EB] rounded-lg cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              <span>{uploading ? 'Uploading...' : 'Upload Profile Photo'}</span>
              <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleAvatarUpload} className="hidden" />
            </label>
            {avatarUrl && (
              <button
                type="button"
                disabled={uploading || saving}
                onClick={() => {
                  if (avatarUrl !== p?.avatarUrl && avatarUrl.startsWith('/api/storage/avatar/')) {
                    void apiFetch('/api/uploads/avatar', { method: 'DELETE', body: JSON.stringify({ url: avatarUrl }) }).catch(() => {});
                  }
                  setAvatarUrl(null);
                }}
                className="mt-2 text-xs font-semibold text-[#DC2626] disabled:opacity-50"
              >
                Remove photo
              </button>
            )}
            <p className="mt-1.5 text-xs text-[#697386]">PNG, JPEG, or WebP up to 2MB (optional).</p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-[#111318] mb-1.5">Full Name *</label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Your full legal or professional name"
              className="w-full px-3.5 py-2.5 text-sm border border-[#E5E7EB] rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#111318] mb-1.5">Preferred Display Name *</label>
            <input
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="How members should address you"
              className="w-full px-3.5 py-2.5 text-sm border border-[#E5E7EB] rounded-lg"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-[#111318] mb-1.5">Country *</label>
            <input
              type="text"
              required
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              placeholder="Your country"
              className="w-full px-3.5 py-2.5 text-sm border border-[#E5E7EB] rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#111318] mb-1.5">City / Location *</label>
            <input
              type="text"
              required
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="Your city or region"
              className="w-full px-3.5 py-2.5 text-sm border border-[#E5E7EB] rounded-lg"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#111318] mb-1.5">Professional Biography *</label>
          <textarea
            required
            rows={4}
            minLength={10}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder="Describe your background, engineering focus, and what kind of software you enjoy building."
            className="w-full px-3.5 py-2.5 text-sm border border-[#E5E7EB] rounded-lg"
          />
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={saving}
            className="px-6 py-2.5 text-sm font-semibold text-white bg-[#1877F2] hover:bg-[#1464CC] disabled:opacity-50 rounded-lg"
          >
            {saving ? 'Saving...' : 'Save & Continue'}
          </button>
        </div>
      </form>
    </OnboardingShell>
  );
}

export function OnboardingAcademicPage() {
  const { user, setUser } = useAuth();
  const navigate = useNavigate();
  const p = user?.profile;
  const [institutions, setInstitutions] = useState<Institution[]>([]);
  const [programmes, setProgrammes] = useState<Programme[]>([]);
  const [isIndependent, setIsIndependent] = useState(p?.isIndependent ?? false);
  const [institutionId, setInstitutionId] = useState(p?.institutionId || '');
  const [institutionQuery, setInstitutionQuery] = useState('');
  const [customInstitutionName, setCustomInstitutionName] = useState('');
  const [programmeId, setProgrammeId] = useState(p?.programmeId || '');
  const [academicLevel, setAcademicLevel] = useState(p?.academicLevel || '');
  const [experienceLevel, setExperienceLevel] = useState(p?.experienceLevel || EXPERIENCE_LEVELS[0]);
  const [specialisation, setSpecialisation] = useState(p?.specialisation || '');
  const [areasInput, setAreasInput] = useState((p?.areasOfInterest || []).join(', '));
  const [institutionalEmail, setInstitutionalEmail] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [authExpired, setAuthExpired] = useState(false);
  const submittingRef = useRef(false);

  useEffect(() => {
    apiFetch<{ institutions: Institution[]; programmes: Programme[] }>('/api/institutions').then((d) => {
      setInstitutions(d.institutions);
      setProgrammes(d.programmes);
    });
  }, []);

  const isOtherInstitution = institutionId === OTHER_INSTITUTION_VALUE;
  const normalizedInstQuery = institutionQuery.trim().toLowerCase();
  const filteredInstitutions = normalizedInstQuery
    ? institutions.filter((inst) => {
        const rawShort = inst.shortCode || (inst as unknown as { short_code?: string }).short_code || '';
        return (
          inst.name.toLowerCase().includes(normalizedInstQuery) ||
          rawShort.toLowerCase().includes(normalizedInstQuery)
        );
      })
    : institutions;

  const filteredProgrammes = programmes.filter(
    (pr) =>
      pr.institutionId === institutionId ||
      (pr as unknown as { institution_id: string }).institution_id === institutionId,
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    setError(null);
    setAuthExpired(false);

    if (!isIndependent && isOtherInstitution && customInstitutionName.trim().length < 2) {
      setError('Please enter the name of your school or institution (at least 2 characters).');
      return;
    }

    submittingRef.current = true;
    setSaving(true);
    const areasOfInterest = areasInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    try {
      const res = await apiFetch<{ user: AuthenticatedUser }>('/api/onboarding/academic', {
        method: 'POST',
        body: JSON.stringify({
          isIndependent,
          institutionId: isIndependent ? null : institutionId || null,
          customInstitutionName: isIndependent || !isOtherInstitution ? '' : customInstitutionName.trim(),
          programmeId: isIndependent || isOtherInstitution ? null : programmeId || null,
          academicLevel: isIndependent ? '' : academicLevel,
          experienceLevel,
          specialisation,
          areasOfInterest: areasOfInterest.length ? areasOfInterest : [specialisation],
          institutionalEmail: isIndependent ? '' : institutionalEmail,
        }),
      });
      setUser(res.user);
      navigate('/onboarding/skills');
    } catch (err) {
      setAuthExpired(isSessionError(err));
      setError(err instanceof Error ? err.message : 'Could not save academic and professional details.');
    } finally {
      submittingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <OnboardingShell
      step={2}
      title="Academic & Professional Background"
      subtitle="Identify yourself as an independent developer or optionally link an academic institution or organisation."
    >
      <OnboardingErrorNotice
        message={error}
        showSignInAgain={authExpired}
        onDismiss={() => {
          setError(null);
          setAuthExpired(false);
        }}
      />
      <form onSubmit={handleSubmit} className="mt-4 space-y-5">
        <div className="flex items-center gap-3 p-1 bg-[#F5F7FA] border border-[#E5E7EB] rounded-lg w-fit">
          <button
            type="button"
            onClick={() => setIsIndependent(false)}
            className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors ${
              !isIndependent ? 'bg-white text-[#111318] shadow-xs' : 'text-[#697386]'
            }`}
          >
            Institution / Organisation
          </button>
          <button
            type="button"
            onClick={() => setIsIndependent(true)}
            className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors ${
              isIndependent ? 'bg-white text-[#111318] shadow-xs' : 'text-[#697386]'
            }`}
          >
            Independent Developer
          </button>
        </div>

        {!isIndependent && (
          <div className="space-y-4 p-5 bg-[#F5F7FA] border border-[#E5E7EB] rounded-xl">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-[#111318]">Institution (Optional)</label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#697386] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={institutionQuery}
                    onChange={(e) => setInstitutionQuery(e.target.value)}
                    placeholder="Filter institutions (e.g. UNILAG, OAU, ABU...)"
                    className="w-full pl-8 pr-3 py-2 text-xs border border-[#E5E7EB] rounded-lg bg-white"
                  />
                </div>
                <select
                  value={institutionId}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setInstitutionId(nextVal);
                    setProgrammeId('');
                    if (nextVal !== OTHER_INSTITUTION_VALUE) {
                      setCustomInstitutionName('');
                    }
                  }}
                  className="w-full px-3.5 py-2.5 text-sm border border-[#E5E7EB] rounded-lg bg-white"
                >
                  <option value="">
                    {institutions.length === 0
                      ? 'No institutions registered yet (optional)'
                      : normalizedInstQuery && filteredInstitutions.length === 0
                        ? 'No match — choose "Other" below to add your school'
                        : 'Select institution (optional)'}
                  </option>
                  {filteredInstitutions.map((i) => {
                    const code = i.shortCode || (i as unknown as { short_code?: string }).short_code || '';
                    return (
                      <option key={i.id} value={i.id}>
                        {i.name}
                        {code ? ` (${code})` : ''}
                      </option>
                    );
                  })}
                  <option value={OTHER_INSTITUTION_VALUE}>
                    Other / My school is not listed (enter manually)
                  </option>
                </select>
                {!isOtherInstitution && (
                  <button
                    type="button"
                    onClick={() => {
                      setInstitutionId(OTHER_INSTITUTION_VALUE);
                      setProgrammeId('');
                    }}
                    className="text-xs font-medium text-[#1877F2] hover:underline"
                  >
                    Can&apos;t find your school? Enter it manually
                  </button>
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#111318] mb-1.5">Programme / Field of Study</label>
                <select
                  value={programmeId}
                  disabled={isOtherInstitution}
                  onChange={(e) => setProgrammeId(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-[#E5E7EB] rounded-lg bg-white disabled:bg-[#F5F7FA] disabled:text-[#697386]"
                >
                  <option value="">
                    {isOtherInstitution ? 'Not required for unlisted schools' : 'Select programme (optional)'}
                  </option>
                  {filteredProgrammes.map((pr) => (
                    <option key={pr.id} value={pr.id}>
                      {pr.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {isOtherInstitution && (
              <div>
                <label className="block text-xs font-semibold text-[#111318] mb-1.5">
                  Name of Your School / Institution *
                </label>
                <input
                  type="text"
                  required
                  maxLength={160}
                  value={customInstitutionName}
                  onChange={(e) => setCustomInstitutionName(e.target.value)}
                  placeholder="Type the full name of your university, polytechnic, or college"
                  className="w-full px-3.5 py-2.5 text-sm border border-[#1877F2]/50 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#1877F2]/20"
                />
                <p className="mt-1 text-xs text-[#697386]">
                  We&apos;ll save your school name and keep it available for verification by administrators.
                </p>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#111318] mb-1.5">Academic Level</label>
                <input
                  type="text"
                  value={academicLevel}
                  onChange={(e) => setAcademicLevel(e.target.value)}
                  placeholder="e.g. 200 Level / Graduate / Alumni"
                  className="w-full px-3.5 py-2.5 text-sm border border-[#E5E7EB] rounded-lg bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#111318] mb-1.5">
                  Institutional Email (Optional Verification)
                </label>
                <input
                  type="email"
                  value={institutionalEmail}
                  onChange={(e) => setInstitutionalEmail(e.target.value)}
                  placeholder="name@institution.edu"
                  className="w-full px-3.5 py-2.5 text-sm border border-[#E5E7EB] rounded-lg bg-white"
                />
              </div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-[#111318] mb-1.5">Experience Level *</label>
            <select
              required
              value={experienceLevel}
              onChange={(e) => setExperienceLevel(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm border border-[#E5E7EB] rounded-lg bg-white"
            >
              {EXPERIENCE_LEVELS.map((lvl) => (
                <option key={lvl} value={lvl}>
                  {lvl}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#111318] mb-1.5">Primary Specialisation *</label>
            <input
              type="text"
              required
              value={specialisation}
              onChange={(e) => setSpecialisation(e.target.value)}
              placeholder="e.g. Full-Stack Developer, UI/UX Designer"
              className="w-full px-3.5 py-2.5 text-sm border border-[#E5E7EB] rounded-lg"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#111318] mb-1.5">
            Areas of Interest * (comma-separated)
          </label>
          <input
            type="text"
            required
            value={areasInput}
            onChange={(e) => setAreasInput(e.target.value)}
            placeholder="Distributed Systems, FinTech, Web Accessibility, AI Workflows"
            className="w-full px-3.5 py-2.5 text-sm border border-[#E5E7EB] rounded-lg"
          />
        </div>

        <div className="flex items-center justify-between pt-2">
          <Link to="/onboarding/personal" className="text-sm font-medium text-[#697386] hover:text-[#111318]">
            ← Back
          </Link>
          <button
            type="submit"
            disabled={saving}
            className="px-6 py-2.5 text-sm font-semibold text-white bg-[#1877F2] hover:bg-[#1464CC] disabled:opacity-50 rounded-lg"
          >
            {saving ? 'Saving...' : 'Save & Continue'}
          </button>
        </div>
      </form>
    </OnboardingShell>
  );
}

export function OnboardingSkillsPage() {
  const { user, setUser } = useAuth();
  const navigate = useNavigate();
  const p = user?.profile;

  const [categories, setCategories] = useState<SkillCategory[]>([]);
  const [skills, setSkills] = useState<SkillItem[]>([]);
  const [activeCat, setActiveCat] = useState('');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<
    Array<{ skillId: string; skillName: string; proficiency: SkillProficiency; experienceType: SkillExperienceType }>
  >(() =>
    (p?.skills || []).map((s) => ({
      skillId: s.skillId,
      skillName: s.skillName,
      proficiency: s.proficiency,
      experienceType: s.experienceType,
    })),
  );
  const [githubUrl, setGithubUrl] = useState(p?.githubUrl || '');
  const [linkedinUrl, setLinkedinUrl] = useState(p?.linkedinUrl || '');
  const [portfolioUrl, setPortfolioUrl] = useState(p?.portfolioUrl || '');
  const [suggestName, setSuggestName] = useState('');
  const [suggestMsg, setSuggestMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [authExpired, setAuthExpired] = useState(false);
  const submittingRef = useRef(false);

  useEffect(() => {
    apiFetch<{ categories: SkillCategory[]; skills: Array<SkillItem & { category_id: string }> }>('/api/skills').then(
      (d) => {
        setCategories(d.categories);
        setSkills(
          d.skills.map((s) => ({
            ...s,
            categoryId: s.categoryId || s.category_id,
          })),
        );
      },
    );
  }, []);

  const visibleSkills = skills.filter((s) => {
    if (activeCat && s.categoryId !== activeCat) return false;
    if (search && !s.name.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  const toggleSkill = (skill: SkillItem) => {
    setSelected((prev) => {
      const exists = prev.find((x) => x.skillId === skill.id);
      if (exists) return prev.filter((x) => x.skillId !== skill.id);
      return [
        ...prev,
        { skillId: skill.id, skillName: skill.name, proficiency: 'Intermediate', experienceType: 'practical' },
      ];
    });
  };

  const updateSelected = (
    skillId: string,
    patch: Partial<{ proficiency: SkillProficiency; experienceType: SkillExperienceType }>,
  ) => {
    setSelected((prev) => prev.map((s) => (s.skillId === skillId ? { ...s, ...patch } : s)));
  };

  const handleSuggestSkill = async () => {
    if (!suggestName.trim()) return;
    setError(null);
    setAuthExpired(false);
    try {
      await apiFetch('/api/skills/suggest', {
        method: 'POST',
        body: JSON.stringify({ name: suggestName.trim(), categoryId: activeCat || undefined }),
      });
      setSuggestMsg(`"${suggestName.trim()}" submitted for administrator review.`);
      setSuggestName('');
    } catch (err) {
      setAuthExpired(isSessionError(err));
      setError(err instanceof Error ? err.message : 'Could not suggest skill.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    if (selected.length === 0) {
      setError('Select at least one technical skill.');
      return;
    }
    setError(null);
    setAuthExpired(false);
    submittingRef.current = true;
    setSaving(true);
    try {
      const res = await apiFetch<{ user: AuthenticatedUser }>('/api/onboarding/skills', {
        method: 'POST',
        body: JSON.stringify({
          skills: selected.map((s) => ({
            skillId: s.skillId,
            proficiency: s.proficiency,
            experienceType: s.experienceType,
          })),
          githubUrl,
          linkedinUrl,
          portfolioUrl,
        }),
      });
      setUser(res.user);
      navigate('/onboarding/collaboration');
    } catch (err) {
      setAuthExpired(isSessionError(err));
      setError(err instanceof Error ? err.message : 'Could not save skills.');
    } finally {
      submittingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <OnboardingShell
      step={3}
      title="Technical Skills & Developer Profiles"
      subtitle="Select your skills from the directory, set proficiency levels, and distinguish practical experience from active learning."
    >
      <OnboardingErrorNotice
        message={error}
        showSignInAgain={authExpired}
        onDismiss={() => {
          setError(null);
          setAuthExpired(false);
        }}
      />
      {suggestMsg && <SuccessBanner message={suggestMsg} onDismiss={() => setSuggestMsg(null)} />}

      <form onSubmit={handleSubmit} className="mt-4 space-y-6">
        {/* Directory Browser */}
        <div className="border border-[#E5E7EB] rounded-xl p-4 bg-[#F5F7FA]">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
            <div className="relative">
              <Search className="w-4 h-4 text-[#697386] absolute left-3 top-3" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search skills directory..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#E5E7EB] rounded-lg"
              />
            </div>
            <select
              value={activeCat}
              onChange={(e) => setActiveCat(e.target.value)}
              className="px-3 py-2 text-sm bg-white border border-[#E5E7EB] rounded-lg"
            >
              <option value="">All Skill Categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="max-h-52 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 gap-2 pr-1">
            {visibleSkills.map((s) => {
              const isChosen = selected.some((x) => x.skillId === s.id);
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => toggleSkill(s)}
                  className={`text-left px-3 py-2 rounded-lg text-xs font-medium border transition-colors truncate ${
                    isChosen
                      ? 'bg-[#1877F2] text-white border-[#1877F2]'
                      : 'bg-white text-[#111318] border-[#E5E7EB] hover:border-[#1877F2]/50'
                  }`}
                >
                  {s.name}
                </button>
              );
            })}
          </div>

          <div className="mt-3 pt-3 border-t border-[#E5E7EB] flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={suggestName}
              onChange={(e) => setSuggestName(e.target.value)}
              placeholder="Missing a skill? Suggest it to admins"
              className="flex-1 min-w-[200px] px-3 py-1.5 text-xs bg-white border border-[#E5E7EB] rounded-lg"
            />
            <button
              type="button"
              onClick={handleSuggestSkill}
              className="px-3 py-1.5 text-xs font-semibold text-[#1877F2] bg-white border border-[#E5E7EB] hover:bg-[#F5F7FA] rounded-lg"
            >
              Suggest Skill
            </button>
          </div>
        </div>

        {/* Selected Skills Configuration */}
        {selected.length > 0 && (
          <div className="space-y-2.5">
            <h2 className="text-xs font-semibold text-[#111318] uppercase tracking-wider">
              Selected Skills ({selected.length})
            </h2>
            <div className="divide-y divide-[#E5E7EB] border border-[#E5E7EB] rounded-xl">
              {selected.map((s) => (
                <div
                  key={s.skillId}
                  className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white first:rounded-t-xl last:rounded-b-xl"
                >
                  <span className="text-sm font-semibold text-[#111318]">{s.skillName}</span>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={s.proficiency}
                      onChange={(e) =>
                        updateSelected(s.skillId, { proficiency: e.target.value as SkillProficiency })
                      }
                      className="px-2.5 py-1.5 text-xs border border-[#E5E7EB] rounded-md bg-white"
                    >
                      <option value="Beginner">Beginner</option>
                      <option value="Intermediate">Intermediate</option>
                      <option value="Advanced">Advanced</option>
                      <option value="Expert">Expert</option>
                    </select>
                    <select
                      value={s.experienceType}
                      onChange={(e) =>
                        updateSelected(s.skillId, { experienceType: e.target.value as SkillExperienceType })
                      }
                      className="px-2.5 py-1.5 text-xs border border-[#E5E7EB] rounded-md bg-white"
                    >
                      <option value="practical">Practical Experience</option>
                      <option value="learning">Actively Learning</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => setSelected((prev) => prev.filter((x) => x.skillId !== s.skillId))}
                      className="text-xs text-[#DC2626] hover:underline px-2"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Developer Links */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-[#111318] mb-1.5">GitHub URL</label>
            <input
              type="url"
              value={githubUrl}
              onChange={(e) => setGithubUrl(e.target.value)}
              placeholder="https://github.com/username"
              className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#111318] mb-1.5">LinkedIn URL</label>
            <input
              type="url"
              value={linkedinUrl}
              onChange={(e) => setLinkedinUrl(e.target.value)}
              placeholder="https://linkedin.com/in/username"
              className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#111318] mb-1.5">Portfolio / Website</label>
            <input
              type="url"
              value={portfolioUrl}
              onChange={(e) => setPortfolioUrl(e.target.value)}
              placeholder="https://portfolio.dev"
              className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
            />
          </div>
        </div>

        <div className="flex items-center justify-between pt-2">
          <Link to="/onboarding/academic" className="text-sm font-medium text-[#697386] hover:text-[#111318]">
            ← Back
          </Link>
          <button
            type="submit"
            disabled={saving}
            className="px-6 py-2.5 text-sm font-semibold text-white bg-[#1877F2] hover:bg-[#1464CC] disabled:opacity-50 rounded-lg"
          >
            {saving ? 'Saving...' : 'Save & Continue'}
          </button>
        </div>
      </form>
    </OnboardingShell>
  );
}

export function OnboardingCollaborationPage() {
  const { user, setUser } = useAuth();
  const navigate = useNavigate();
  const p = user?.profile;

  const [preferredCategories, setPreferredCategories] = useState<string[]>(p?.preferredCategories || ['Web Applications']);
  const [availability, setAvailability] = useState(p?.availability || AVAILABILITY_OPTIONS[1]);
  const [collaborationArrangement, setCollaborationArrangement] = useState(
    p?.collaborationArrangement || COLLABORATION_ARRANGEMENTS[0],
  );
  const [projectIntent, setProjectIntent] = useState<'join' | 'lead' | 'both'>(p?.projectIntent || 'both');
  const [interestsText, setInterestsText] = useState(
    (p?.professionalInterests || ['Open Source', 'Product Engineering']).join(', '),
  );
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [acceptPrivacy, setAcceptPrivacy] = useState(false);
  const [acceptGuidelines, setAcceptGuidelines] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [authExpired, setAuthExpired] = useState(false);
  const submittingRef = useRef(false);

  const toggleCat = (cat: string) => {
    setPreferredCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat],
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    if (preferredCategories.length === 0) {
      setError('Select at least one preferred project category.');
      return;
    }
    if (!acceptTerms || !acceptPrivacy || !acceptGuidelines) {
      setError('You must accept Terms of Service, Privacy Policy, and Community Guidelines to activate your account.');
      return;
    }
    setError(null);
    setAuthExpired(false);
    submittingRef.current = true;
    setSaving(true);
    try {
      const professionalInterests = interestsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const res = await apiFetch<{ user: AuthenticatedUser }>('/api/onboarding/complete', {
        method: 'POST',
        body: JSON.stringify({
          preferredCategories,
          availability,
          collaborationArrangement,
          projectIntent,
          professionalInterests: professionalInterests.length ? professionalInterests : ['Software Collaboration'],
          acceptTerms: true,
          acceptPrivacy: true,
          acceptGuidelines: true,
        }),
      });
      setUser(res.user);
      navigate('/onboarding/complete');
    } catch (err) {
      setAuthExpired(isSessionError(err));
      setError(err instanceof Error ? err.message : 'Unable to complete onboarding.');
    } finally {
      submittingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <OnboardingShell
      step={4}
      title="Collaboration Preferences & Community Agreement"
      subtitle="Configure how you want to partner with teams and confirm DEVBUILD community standards."
    >
      <OnboardingErrorNotice
        message={error}
        showSignInAgain={authExpired}
        onDismiss={() => {
          setError(null);
          setAuthExpired(false);
        }}
      />
      <form onSubmit={handleSubmit} className="mt-4 space-y-6">
        <div>
          <label className="block text-xs font-semibold text-[#111318] mb-2">Preferred Project Categories *</label>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {PROJECT_CATEGORIES.map((cat) => {
              const active = preferredCategories.includes(cat);
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => toggleCat(cat)}
                  className={`px-3 py-2 text-xs font-medium rounded-lg border text-left transition-colors ${
                    active
                      ? 'bg-[#1877F2] text-white border-[#1877F2]'
                      : 'bg-white text-[#111318] border-[#E5E7EB] hover:bg-[#F5F7FA]'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-[#111318] mb-1.5">Weekly Availability *</label>
            <select
              value={availability}
              onChange={(e) => setAvailability(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm border border-[#E5E7EB] rounded-lg bg-white"
            >
              {AVAILABILITY_OPTIONS.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#111318] mb-1.5">Collaboration Arrangement *</label>
            <select
              value={collaborationArrangement}
              onChange={(e) => setCollaborationArrangement(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm border border-[#E5E7EB] rounded-lg bg-white"
            >
              {COLLABORATION_ARRANGEMENTS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#111318] mb-2">How do you want to participate? *</label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {[
              { id: 'join', label: 'Join existing projects' },
              { id: 'lead', label: 'Lead & launch projects' },
              { id: 'both', label: 'Both join and lead' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setProjectIntent(opt.id as 'join' | 'lead' | 'both')}
                className={`px-4 py-2.5 text-xs font-semibold rounded-lg border transition-colors ${
                  projectIntent === opt.id
                    ? 'bg-[#1877F2]/10 border-[#1877F2] text-[#1877F2]'
                    : 'bg-white border-[#E5E7EB] text-[#111318]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#111318] mb-1.5">
            Professional Interests (comma-separated)
          </label>
          <input
            type="text"
            required
            value={interestsText}
            onChange={(e) => setInterestsText(e.target.value)}
            className="w-full px-3.5 py-2.5 text-sm border border-[#E5E7EB] rounded-lg"
          />
        </div>

        <div className="p-4 bg-[#F5F7FA] border border-[#E5E7EB] rounded-xl space-y-3">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#697386]">
            Policy Agreement · Version {CURRENT_POLICY_VERSIONS.guidelines}
          </p>
          <label className="flex items-start gap-2.5 cursor-pointer text-xs text-[#111318]">
            <input
              type="checkbox"
              checked={acceptTerms}
              onChange={(e) => setAcceptTerms(e.target.checked)}
              className="mt-0.5 rounded border-[#E5E7EB]"
            />
            <span>
              I accept the{' '}
              <Link to="/terms" target="_blank" className="text-[#1877F2] underline">
                Terms of Service
              </Link>{' '}
              (v{CURRENT_POLICY_VERSIONS.terms}).
            </span>
          </label>
          <label className="flex items-start gap-2.5 cursor-pointer text-xs text-[#111318]">
            <input
              type="checkbox"
              checked={acceptPrivacy}
              onChange={(e) => setAcceptPrivacy(e.target.checked)}
              className="mt-0.5 rounded border-[#E5E7EB]"
            />
            <span>
              I accept the{' '}
              <Link to="/privacy" target="_blank" className="text-[#1877F2] underline">
                Privacy Policy
              </Link>{' '}
              (v{CURRENT_POLICY_VERSIONS.privacy}).
            </span>
          </label>
          <label className="flex items-start gap-2.5 cursor-pointer text-xs text-[#111318]">
            <input
              type="checkbox"
              checked={acceptGuidelines}
              onChange={(e) => setAcceptGuidelines(e.target.checked)}
              className="mt-0.5 rounded border-[#E5E7EB]"
            />
            <span>
              I agree to abide by the{' '}
              <Link to="/community-guidelines" target="_blank" className="text-[#1877F2] underline">
                Community Guidelines
              </Link>{' '}
              (v{CURRENT_POLICY_VERSIONS.guidelines}).
            </span>
          </label>
        </div>

        <div className="flex items-center justify-between pt-2">
          <Link to="/onboarding/skills" className="text-sm font-medium text-[#697386] hover:text-[#111318]">
            ← Back
          </Link>
          <button
            type="submit"
            disabled={saving}
            className="px-6 py-2.5 text-sm font-semibold text-white bg-[#1877F2] hover:bg-[#1464CC] disabled:opacity-50 rounded-lg"
          >
            {saving ? 'Activating Account...' : 'Complete Onboarding'}
          </button>
        </div>
      </form>
    </OnboardingShell>
  );
}

export function OnboardingCompletePage() {
  const { user } = useAuth();
  if (!user) return <Navigate to="/auth/sign-in" replace />;
  if (user.accountState !== 'active') return <Navigate to="/onboarding" replace />;

  return (
    <div className="min-h-screen bg-[#F5F7FA] flex items-center justify-center p-4">
      <div className="max-w-lg w-full bg-white border border-[#E5E7EB] rounded-2xl p-8 text-center shadow-xs">
        <div className="w-12 h-12 rounded-full bg-[#1877F2]/10 text-[#1877F2] flex items-center justify-center mx-auto">
          <Check className="w-6 h-6" />
        </div>
        <h1 className="mt-4 text-2xl font-bold text-[#111318]">Welcome to DEVBUILD</h1>
        <p className="mt-2 text-sm text-[#697386]">
          Your developer profile is now active. You have full access to Developer Discovery, Project Workspaces,
          Real-Time Messaging, Community Discussions, and Code Reviews.
        </p>
        <div className="mt-6 flex flex-col sm:flex-row justify-center gap-3">
          <Link
            to="/app/dashboard"
            className="px-5 py-2.5 text-sm font-semibold text-white bg-[#1877F2] hover:bg-[#1464CC] rounded-lg"
          >
            Go to Member Dashboard
          </Link>
          <Link
            to="/app/projects"
            className="px-5 py-2.5 text-sm font-semibold text-[#111318] bg-[#F5F7FA] border border-[#E5E7EB] hover:bg-[#E5E7EB] rounded-lg"
          >
            Explore Projects
          </Link>
        </div>
      </div>
    </div>
  );
}
