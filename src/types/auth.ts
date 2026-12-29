export type UserRole = 'user' | 'club-secretary' | 'admin' | 'president' | 'treasurer' | 'advisor' | 'teacher';

// Club member roles
export type ClubMemberRole = 'president' | 'vice-president' | 'treasurer' | 'secretary' | 'coordinator' | 'member';

// Permission role assigned to custom roles
export type PermissionRole = 'president' | 'secretary' | 'treasurer' | 'standard' | null;

// Club message structure
export interface ClubMessage {
  id?: string;
  clubId: string;
  clubName: string;
  senderId: string;
  senderName: string;
  senderRole: string;
  title: string;
  body: string;
  createdAt: Date;
}

// Club member structure (stored as subcollection in club)
export interface ClubMember {
  id?: string;
  _id?: string;
  userId?: string;
  name: string;
  email: string;
  role: string;
  boardType: 'main' | 'executive' | 'member';
  academicYear?: string;
  profileImage?: string;
  joinedAt: Date;
  leftAt?: Date;
  termYear?: string;
  isCurrent?: boolean;
  permissionRole?: PermissionRole;
}

// Club membership for multi-club support
export interface ClubMembership {
  clubId: string;
  clubName: string;
  clubImage?: string;
  clubIcon?: string;
  clubColor?: string;
  clubSlug?: string;
  role: string;
  boardType?: 'main' | 'executive' | 'member';
  officerRole?: 'secretary' | 'president' | 'treasurer' | null;
  permissionRole?: PermissionRole;
  isCurrent?: boolean;
  joinedAt: Date;
  canManageMembers?: boolean;
  canEditClubDetails?: boolean;
  canManageEvents?: boolean;
  canCreateEventDraft?: boolean;
  isTYOfficer?: boolean;
}

export interface User {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  roles?: UserRole[];
  clubId?: string;
  clubName?: string;
  managedClubs?: string[];
  profileImage?: string;
  createdAt?: Date;
  updatedAt?: Date;
  likedClubs?: string[];
}

export interface AuthState {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  memberships: ClubMembership[];
}

export interface AuthContextType extends AuthState {
  login: (email: string, password: string) => Promise<{ success: boolean; error?: string; remainingAttempts?: number; lockoutDuration?: number }>;
  signUp: (email: string, password: string, name: string, otp: string) => Promise<{ success: boolean; error?: string }>;
  signInWithGoogle: (credential?: string) => Promise<{ success: boolean; error?: string; needsSignup?: boolean; googleData?: { email: string; name: string; credential: string } }>;
  signUpWithGoogle: (credential: string, password: string, name?: string) => Promise<{ success: boolean; error?: string }>;
  sendOtp: (email: string) => Promise<{ success: boolean; error?: string }>;
  verifyOtp: (email: string, otp: string) => Promise<{ success: boolean; error?: string }>;
  logout: () => Promise<void>;
  updateUser: (userData: Partial<User>) => void;
  resetPassword: (email: string) => Promise<void>;
  refreshMemberships: () => Promise<void>;
}

export interface DBUser {
  email: string;
  name: string;
  role: UserRole;
  clubId?: string;
  clubName?: string;
  profileImage?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface DBClub {
  id?: string;
  name: string;
  slug?: string;
  description: string;
  category: 'technical' | 'academic' | 'cultural' | 'sports' | 'other';
  members: number;
  icon?: string;
  image: string;
  color?: string;
  upcomingEvents?: number;
  secretaryId?: string;
  secretaryEmail?: string;
  presidentId?: string;
  presidentEmail?: string;
  treasurerId?: string;
  treasurerEmail?: string;
  advisorId?: string;
  advisorEmail?: string;
  advisorName?: string;
  whatsappUrl?: string;
  instagramUrl?: string;
  linkedinUrl?: string;
  websiteUrl?: string;
  currentTerm?: string;
  createdAt: Date;
  updatedAt: Date;
  departments?: string[];
  fullForm?: string;
}

export interface Attachment {
  url: string;
  publicId: string;
  type: 'image' | 'video' | 'pdf' | 'link';
  label?: string;
}

export interface DBTask {
  id: string;
  title: string;
  description: string;
  clubId: string;
  assignedTo: string[];
  assignedToEmails: string[];
  status: 'pending' | 'in-progress' | 'completed';
  deadline?: string;
  relatedEventId?: string;
  relatedEventTitle?: string;
  createdBy: string;
  createdById: string;
  createdAt: string;
  updatedAt: string;
}

export interface DBPost {
  id?: string;
  title: string;
  content: string;
  clubId: string;
  clubName: string;
  clubImage?: string;
  authorId: string;
  authorName: string;
  type: 'event' | 'announcement' | 'post' | 'service';
  status: 'draft' | 'published';
  visibility?: 'public' | 'private';
  date?: string;
  time?: string;
  timeFrom?: string;
  timeTo?: string;
  location?: string;
  locationType?: 'campus' | 'external';
  locationUrl?: string;
  rsvps?: number;
  registrationStart?: string;
  registrationStartTime?: string;
  registrationEnd?: string;
  registrationEndTime?: string;
  coverImage?: string;
  image?: string;
  registrationLink?: string;
  responseSpreadsheetUrl?: string;
  eventWhatsappLink?: string;
  totalSessions?: number;
  attachments?: Attachment[];
  eventPhotos?: Attachment[];
  descriptionImages?: string[];
  relatedEventId?: string;
  relatedEventTitle?: string;
  eventManagerEmail?: string;
  approvedBy?: string;
  approvedByName?: string;
  approvedAt?: Date;
  budgetImage?: string;
  budgetVerified?: boolean;
  budgetVerifiedBy?: string;
  budgetVerifiedAt?: Date;
  reportUrl?: string;
  reportSubmittedByName?: string;
  reportSubmittedAt?: Date;
  certificateTemplate?: {
    templateUrl: string;
    namePosition: {
      x: number;
      y: number;
      fontSize: number;
      fontFamily: string;
      color: string;
    };
  };
  createdAt: Date;
  updatedAt: Date;
}

export interface DBNotification {
  id?: string;
  title: string;
  message: string;
  type: 'system' | 'club' | 'event' | 'announcement' | 'info' | 'warning' | 'success';
  userId?: string;
  clubId?: string;
  relatedId?: string;
  link?: string;
  read: boolean;
  readBy?: string[];
  createdAt: Date;
}

export interface EventRSVP {
  id?: string;
  eventId: string;
  name: string;
  email: string;
  rsvpedAt: Date;
  attendance?: 'present' | 'absent' | 'pending';
  sessionAttendance?: Record<string, 'present' | 'absent' | 'pending'>;
  certificateUrl?: string;
  source?: 'rsvp' | 'manual' | 'import';
}

export interface EventInterest {
  id?: string;
  eventId: string;
  userId: string;
  userEmail: string;
  userName?: string;
  interestedAt: Date;
}

export interface CertificateNamePosition {
  x: number;
  y: number;
  fontSize: number;
  fontFamily: string;
  color: string;
}

export function derivePermissions(m: ClubMembership): ClubMembership {
  const r = m.role.toLowerCase().trim();
  const perm = m.permissionRole?.toLowerCase();
  const isMain = m.boardType === 'main';
  const isExec = m.boardType === 'executive' || r.includes('assistant');

  const isTYOfficer = Boolean(
    (!isExec && isMain && (
      perm === 'president' || perm === 'secretary' ||
      r === 'president' || r === 'secretary' || r === 'vice-president' ||
      r.includes('president') || (r.includes('secretary') && !r.includes('assistant'))
    )) || m.officerRole === 'president' || m.officerRole === 'secretary'
  );

  const canManageEvents = isTYOfficer;
  const canCreateEventDraft = isExec || canManageEvents;

  const canManageMembers = Boolean(
    (!isExec && isMain && (
      perm === 'president' || perm === 'secretary' ||
      r === 'president' || r === 'vice-president' || r === 'secretary' || r === 'advisor'
    )) || m.officerRole === 'president' || m.officerRole === 'secretary'
  );

  const canEditClubDetails = Boolean(
    (!isExec && isMain && (
      perm === 'president' || perm === 'secretary' || perm === 'treasurer' ||
      r === 'president' || r === 'secretary' || r === 'treasurer' || r === 'advisor' ||
      r.includes('president') || (r.includes('secretary') && !r.includes('assistant'))
    )) || m.officerRole === 'president' || m.officerRole === 'secretary' || m.officerRole === 'treasurer'
  );

  return { ...m, isTYOfficer, canManageEvents, canCreateEventDraft, canManageMembers, canEditClubDetails };
}
