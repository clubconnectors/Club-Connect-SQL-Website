import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, Mail, Copy, ChevronRight, Users } from 'lucide-react';
import { ClubMember } from '../types/auth';
import { getMemberProfileMemberships } from '../lib/dbService';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import { optimizeCloudinaryUrl } from '../lib/cloudinary';

interface MemberProfileModalProps {
  member: ClubMember;
  onClose: () => void;
}

interface ClubMembership {
  clubId: string;
  clubName: string;
  clubImage?: string;
  clubIcon?: string;
  clubSlug?: string;
  role: string;
  boardType?: 'main' | 'executive' | 'member';
  academicYear?: string;
  termYear?: string;
  joinedAt: string | Date;
  isCurrent?: boolean;
  permissionRole?: string | null;
}

// Board display label including year abbreviation
const BOARD_LABEL: Record<string, string> = {
  main: 'Main Board (TY)',
  executive: 'Executive Board (SY)',
  member: 'Member Board (FY)',
};

// Role pill colors — works on dark bg
function getRoleStyle(role: string): string {
  const r = role.toLowerCase();
  if (r.includes('president')) return 'text-amber-400 border-amber-500/40 bg-amber-500/10';
  if (r.includes('secretary')) return 'text-blue-400 border-blue-500/40 bg-blue-500/10';
  if (r.includes('treasurer')) return 'text-emerald-400 border-emerald-500/40 bg-emerald-500/10';
  if (r.includes('advisor')) return 'text-violet-400 border-violet-500/40 bg-violet-500/10';
  if (r.includes('coordinator')) return 'text-cyan-400 border-cyan-500/40 bg-cyan-500/10';
  if (r.includes('vice')) return 'text-orange-400 border-orange-500/40 bg-orange-500/10';
  return 'text-slate-300 border-slate-600/60 bg-slate-700/40';
}

// Board pill colors
function getBoardStyle(boardType: string): string {
  if (boardType === 'main') return 'text-amber-400 border-amber-500/40 bg-amber-500/10';
  if (boardType === 'executive') return 'text-violet-400 border-violet-500/40 bg-violet-500/10';
  return 'text-sky-400 border-sky-500/40 bg-sky-500/10';
}

// Term year pill
function getTermStyle(): string {
  return 'text-slate-400 border-slate-600/40 bg-slate-700/30';
}

function formatDate(date: string | Date | undefined): string {
  if (!date) return '';
  return new Date(date).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
}

// Avatar initials background gradient based on first char
function getAvatarGradient(name: string): string {
  const gradients = [
    'from-blue-600 to-indigo-700',
    'from-violet-600 to-purple-700',
    'from-emerald-600 to-teal-700',
    'from-amber-500 to-orange-600',
    'from-rose-600 to-pink-700',
    'from-cyan-600 to-blue-700',
  ];
  const idx = (name.charCodeAt(0) || 0) % gradients.length;
  return gradients[idx];
}

export default function MemberProfileModal({ member, onClose }: MemberProfileModalProps) {
  const [memberships, setMemberships] = useState<ClubMembership[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [copied, setCopied] = useState(false);

  useBodyScrollLock(true);

  useEffect(() => {
    const load = async () => {
      if (!member.email) { setIsLoading(false); return; }
      const data = await getMemberProfileMemberships(member.email);
      setMemberships(data);
      setIsLoading(false);
    };
    load();
  }, [member.email]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const currentClubs = memberships.filter(m => m.isCurrent);
  const pastClubs = memberships.filter(m => !m.isCurrent);

  const handleCopyEmail = () => {
    if (!member.email) return;
    navigator.clipboard.writeText(member.email).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  // Determine display label for the badge below the name
  const roleBadgeLabel = (() => {
    if (member.role && member.role !== 'Member') return member.role;
    if (member.boardType === 'main') return 'TY Student';
    if (member.boardType === 'executive') return 'SY Student';
    return 'FY Student';
  })();

  const avatarGradient = getAvatarGradient(member.name);

  const modalContent = (
    <div
      className="fixed inset-0 z-[9999] flex items-end sm:items-center justify-center"
      onClick={onClose}
    >
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/50 dark:bg-black/70 backdrop-blur-sm" />

      {/* Sheet */}
      <div
        className="
          relative w-full sm:w-[480px] md:w-[560px] mx-auto
          flex flex-col
          rounded-t-3xl sm:rounded-3xl
          overflow-hidden
          max-h-[94vh] sm:max-h-[88vh]
          shadow-2xl
          bg-white dark:bg-[#0f1623]
          border-t border-x border-slate-200/80 dark:border-white/[0.06]
          sm:border sm:border-slate-200/80 sm:dark:border-white/[0.06]
        "
        onClick={e => e.stopPropagation()}
      >
        {/* Drag pill — mobile only */}
        <div className="sm:hidden flex justify-center pt-3 pb-0 flex-shrink-0">
          <div className="w-9 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>

        {/* ── Header ────────────────────────────────── */}
        <div className="flex items-center px-4 pt-3 pb-4 sm:pt-5 flex-shrink-0">
          <button
            onClick={onClose}
            className="
              w-9 h-9 rounded-full flex items-center justify-center
              text-slate-500 dark:text-slate-400
              hover:bg-slate-100 dark:hover:bg-white/10
              hover:text-slate-900 dark:hover:text-white
              transition-colors
            "
            aria-label="Close"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h2 className="flex-1 text-center text-[15px] font-bold text-slate-900 dark:text-white tracking-wide">
            Member Profile
          </h2>
          {/* Spacer to balance arrow */}
          <div className="w-9" />
        </div>

        {/* ── Scrollable body ───────────────────────── */}
        <div className="flex-1 overflow-y-auto overscroll-contain">

          {/* ── Profile card ──────────────────────── */}
          <div className="mx-4 mb-5 rounded-2xl bg-slate-50 dark:bg-[#161e2d] border border-slate-200/70 dark:border-white/[0.06] p-5">

            {/* Avatar with gradient ring */}
            <div className="flex justify-center mb-4">
              <div className="relative">
                {/* Ring */}
                <div className="
                  absolute inset-0 rounded-full
                  bg-gradient-to-br from-blue-500 via-indigo-500 to-violet-600
                  p-[2.5px]
                  scale-110
                " />
                {/* Avatar */}
                <div className="relative w-[72px] h-[72px] sm:w-20 sm:h-20 rounded-full overflow-hidden bg-slate-200 dark:bg-slate-800 ring-[3px] ring-slate-50 dark:ring-[#161e2d]">
                  {member.profileImage ? (
                    <img src={optimizeCloudinaryUrl(member.profileImage, 300)} alt={member.name} className="w-full h-full object-cover" />
                  ) : (
                    <div className={`w-full h-full flex items-center justify-center bg-gradient-to-br ${avatarGradient}`}>
                      <span className="text-2xl sm:text-3xl font-bold text-white leading-none">
                        {member.name.charAt(0).toUpperCase()}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Name */}
            <p className="text-center text-[22px] sm:text-2xl font-bold text-slate-900 dark:text-white mb-2.5 leading-tight">
              {member.name}
            </p>

            {/* Role badge */}
            <div className="flex justify-center mb-4">
              <span className="
                px-4 py-1.5 rounded-full
                text-sm font-semibold
                bg-[#1e2d4a] dark:bg-[#1e2d4a]
                text-blue-300
                border border-blue-700/50 dark:border-blue-700/50
              ">
                {roleBadgeLabel}
              </span>
            </div>

            {/* Email row */}
            {member.email && (
              <div className="
                flex items-center gap-2.5
                rounded-xl px-3.5 py-3
                bg-slate-100 dark:bg-[#0d1420]
                border border-slate-200/80 dark:border-white/[0.06]
              ">
                <Mail className="w-4 h-4 text-slate-400 flex-shrink-0" />
                <span className="flex-1 text-[13px] text-slate-600 dark:text-slate-300 truncate font-medium">
                  {member.email}
                </span>
                <button
                  onClick={handleCopyEmail}
                  className="w-7 h-7 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-white/10 transition-colors flex-shrink-0"
                  title="Copy email"
                >
                  {copied
                    ? <span className="text-[10px] font-bold text-emerald-500">✓</span>
                    : <Copy className="w-3.5 h-3.5" />
                  }
                </button>
                <button
                  onClick={() => window.open(`mailto:${member.email}`, '_blank')}
                  className="w-7 h-7 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-white/10 transition-colors flex-shrink-0"
                  title="Send email"
                >
                  <ChevronRight className="w-4 h-4 rotate-[-45deg]" />
                </button>
              </div>
            )}
          </div>

          {/* ── Clubs & Positions ─────────────────── */}
          <div className="px-4 pb-6">
            <div className="flex items-center gap-2.5 mb-4">
              <div className="w-1 h-[22px] rounded-full bg-blue-500" />
              <span className="text-[15px] font-bold text-slate-900 dark:text-white">
                Clubs &amp; Positions
              </span>
              <span className="
                min-w-[22px] h-[22px] rounded-full px-1.5
                flex items-center justify-center
                text-[11px] font-bold
                bg-slate-200 dark:bg-slate-700/80
                text-slate-600 dark:text-slate-300
              ">
                {isLoading ? '…' : memberships.length}
              </span>
            </div>

            {isLoading ? (
              <div className="flex flex-col items-center justify-center py-12 gap-3">
                <div className="w-7 h-7 border-[2.5px] border-blue-500 border-t-transparent rounded-full animate-spin" />
                <p className="text-sm text-slate-400 font-medium">Loading…</p>
              </div>
            ) : memberships.length === 0 ? (
              <div className="
                flex flex-col items-center justify-center py-10 gap-2
                rounded-2xl
                border-2 border-dashed border-slate-200 dark:border-white/[0.07]
                bg-slate-50 dark:bg-white/[0.02]
              ">
                <Users className="w-9 h-9 text-slate-300 dark:text-slate-600" />
                <p className="text-[13px] font-semibold text-slate-500 dark:text-slate-500">
                  No club memberships found.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {/* Current clubs */}
                {currentClubs.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center gap-1.5 mb-2">
                      <div className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                      <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400 dark:text-slate-500">
                        Current
                      </span>
                    </div>
                    {currentClubs.map((m, i) => (
                      <ClubCard key={`c${i}`} m={m} isCurrent />
                    ))}
                  </div>
                )}

                {/* Past clubs */}
                {pastClubs.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center gap-1.5 mb-2 mt-4">
                      <div className="w-1.5 h-1.5 rounded-full bg-slate-400 dark:bg-slate-600" />
                      <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400 dark:text-slate-500">
                        Past
                      </span>
                    </div>
                    {pastClubs.map((m, i) => (
                      <ClubCard key={`p${i}`} m={m} isCurrent={false} />
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Bottom note */}
            {!isLoading && member.joinedAt && (
              <p className="mt-5 text-center text-[11px] text-slate-400 dark:text-slate-600 font-medium">
                Joined this club • {formatDate(member.joinedAt)}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
}

/* ── Club Card ─────────────────────────────────────── */
function ClubCard({ m, isCurrent }: { m: ClubMembership; isCurrent: boolean }) {
  const initials = m.clubName.charAt(0).toUpperCase();

  return (
    <div className="
      rounded-2xl overflow-hidden
      bg-slate-50 dark:bg-[#161e2d]
      border border-slate-200/70 dark:border-white/[0.07]
    ">
      {/* Top row: logo + name + active + chevron */}
      <div className="flex items-center gap-3 px-4 pt-4 pb-3">
        {/* Club logo */}
        <div className="
          w-11 h-11 rounded-xl flex-shrink-0 overflow-hidden
          flex items-center justify-center text-lg font-bold
          bg-slate-200 dark:bg-[#0d1420]
          border border-slate-300/50 dark:border-white/[0.08]
        ">
          {m.clubImage ? (
            <img src={m.clubImage} alt={m.clubName} className="w-full h-full object-cover" />
          ) : (
            <span className="text-slate-500 dark:text-slate-400 text-sm font-bold">{initials}</span>
          )}
        </div>

        {/* Name + role subtitle */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className={`font-bold text-[15px] leading-tight ${isCurrent ? 'text-slate-900 dark:text-white' : 'text-slate-500 dark:text-slate-400'}`}>
              {m.clubName}
            </span>
          </div>
          <p className="text-[12px] text-slate-500 dark:text-slate-500 font-medium mt-0.5">
            {m.role}
          </p>
        </div>

        {/* Active badge + chevron */}
        <div className="flex items-center gap-1.5 flex-shrink-0">
          {isCurrent && (
            <span className="
              px-2 py-0.5 rounded-full
              text-[10px] font-bold
              bg-emerald-500/15 dark:bg-emerald-500/15
              text-emerald-600 dark:text-emerald-400
              border border-emerald-500/30
            ">
              Active
            </span>
          )}
          <ChevronRight className={`w-4 h-4 ${isCurrent ? 'text-slate-400 dark:text-slate-500' : 'text-slate-300 dark:text-slate-700'}`} />
        </div>
      </div>

      {/* Divider */}
      <div className="h-px bg-slate-200/80 dark:bg-white/[0.05] mx-4" />

      {/* Bottom row: pills */}
      <div className="flex items-center gap-2 px-4 py-3 flex-wrap">
        {/* Role pill */}
        <span className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${getRoleStyle(m.role)}`}>
          {m.role}
        </span>

        {/* Board type pill */}
        {m.boardType && (
          <span className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${getBoardStyle(m.boardType)}`}>
            {BOARD_LABEL[m.boardType] || m.boardType}
          </span>
        )}

        {/* Term year pill */}
        {m.termYear && (
          <span className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${getTermStyle()}`}>
            {m.termYear}
          </span>
        )}
      </div>
    </div>
  );
}
