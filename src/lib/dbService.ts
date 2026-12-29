import { supabase } from './supabase';
import { loadAccount } from './account';
import {
    Attachment,
    CertificateNamePosition,
    ClubMember,
    ClubMembership,
    ClubMessage,
    DBClub,
    DBNotification,
    DBPost,
    DBTask,
    DBUser,
    EventRSVP,
    User,
} from '../types/auth';

// Everything the pages load from or save to Supabase. The database's access rules decide who may
// do what, so these functions only translate between the pages' field names and the tables'.
// Ids are numbers in the database and strings in the pages. Dates stay ISO strings, as the pages expect.

type Result = { success: boolean; error?: string };

const COLLEGE_EMAIL = /^[^@\s]+@walchandsangli\.ac\.in$/i;
const NOT_ALLOWED = 'You do not have permission to do this.';
const POSTS_LOADED = 200;
const NOTIFICATIONS_LOADED = 50;

/** The answer of a Supabase call, or an exception with a message a person can read. */
const run = async <T>(query: PromiseLike<{ data: T; error: any }>): Promise<NonNullable<T>> => {
    const { data, error } = await query;
    if (!error) return data as NonNullable<T>;
    const refused = error.code === '42501' && /row-level security|permission denied/.test(error.message);
    throw Object.assign(new Error(refused ? NOT_ALLOWED : error.message), { code: error.code });
};

/** For updates and deletes: rows the access rules hide are skipped without an error, so check something changed. */
const runOnRows = async (query: PromiseLike<{ data: any[] | null; error: any }>): Promise<void> => {
    const rows = await run(query);
    if (rows.length === 0) throw new Error(NOT_ALLOWED);
};

/** Runs a page action. On failure it logs and returns the message instead of throwing. */
const attempt = async (what: string, action: () => Promise<unknown>, duplicate?: string): Promise<Result> => {
    try {
        await action();
        return { success: true };
    } catch (error: any) {
        console.error(`Failed to ${what}:`, error);
        return { success: false, error: (error.code === '23505' && duplicate) || error.message || `Failed to ${what}` };
    }
};

/** Loads something for a page. On failure it logs and returns the fallback. */
const load = async <T>(what: string, fallback: T, action: () => Promise<T>): Promise<T> => {
    try {
        return await action();
    } catch (error) {
        console.error(`Failed to load ${what}:`, error);
        return fallback;
    }
};

const sessionUser = async () => (await supabase.auth.getSession()).data.session?.user ?? null;

const requireUserId = async (): Promise<string> => {
    const user = await sessionUser();
    if (!user) throw new Error('Please log in first.');
    return user.id;
};

const str = (value: unknown): string | undefined => (value === null || value === undefined ? undefined : String(value));

/** Renames the given fields and leaves out the ones that are undefined. */
const toRow = (data: any, columns: Record<string, string>): Record<string, any> =>
    Object.fromEntries(
        Object.entries(columns)
            .filter(([field]) => data[field] !== undefined)
            .map(([field, column]) => [column, data[field]])
    );

// ==================== CLUBS ====================

type OfficerKind = 'president' | 'secretary' | 'treasurer' | 'advisor';

const CLUB_COLUMNS = {
    name: 'name',
    description: 'description',
    fullForm: 'full_form',
    whatsappUrl: 'whatsapp_url',
    instagramUrl: 'instagram_url',
    linkedinUrl: 'linkedin_url',
    websiteUrl: 'website_url',
    image: 'image',
    category: 'category',
    departments: 'departments',
};

const officerKind = (row: any): string => row.permission_role || (row.role || '').toLowerCase();

/** Current officers, newest first. Emails are only for signed-in people, so visitors get none. */
const loadOfficers = async (clubId?: string): Promise<any[]> => {
    if (!(await sessionUser())) return [];
    let query = supabase
        .from('club_members')
        .select('*')
        .eq('is_current', true)
        .or('role.ilike.president,role.ilike.secretary,role.ilike.treasurer,role.ilike.advisor,permission_role.not.is.null')
        .order('joined_at', { ascending: false })
        .order('id', { ascending: false });
    if (clubId) query = query.eq('club_id', clubId);
    return run(query);
};

const toClub = (row: any, officers: any[]): DBClub => {
    const officer = (kind: OfficerKind) => officers.find((o) => o.club_id === row.id && officerKind(o) === kind);
    const [president, secretary, treasurer, advisor] = (['president', 'secretary', 'treasurer', 'advisor'] as const).map(officer);
    return {
        id: String(row.id),
        name: row.name,
        slug: row.slug || '',
        description: row.description,
        category: row.category,
        members: row.member_count,
        image: row.image,
        fullForm: row.full_form,
        departments: row.departments,
        whatsappUrl: row.whatsapp_url,
        instagramUrl: row.instagram_url,
        linkedinUrl: row.linkedin_url,
        websiteUrl: row.website_url,
        currentTerm: row.current_term,
        presidentId: str(president?.user_id),
        presidentEmail: president?.email,
        secretaryId: str(secretary?.user_id),
        secretaryEmail: secretary?.email,
        treasurerId: str(treasurer?.user_id),
        treasurerEmail: treasurer?.email,
        advisorId: str(advisor?.user_id),
        advisorEmail: advisor?.email,
        advisorName: advisor?.name,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
    };
};

export const getClubs = (): Promise<DBClub[]> =>
    load('clubs', [], async () => {
        const [clubs, officers] = await Promise.all([
            run(supabase.from('clubs').select('*').order('name')),
            loadOfficers(),
        ]);
        return clubs.map((club) => toClub(club, officers));
    });

export const getClub = (clubId: string): Promise<DBClub | null> =>
    load('club', null, async () => {
        const [club, officers] = await Promise.all([
            run(supabase.from('clubs').select('*').eq('id', clubId).maybeSingle()),
            loadOfficers(clubId),
        ]);
        return club ? toClub(club, officers) : null;
    });

export const createClub = (clubData: Omit<DBClub, 'id' | 'createdAt' | 'updatedAt'>): Promise<string | null> =>
    load('the new club', null, async () => {
        const slug = clubData.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
        const row = { ...toRow(clubData, CLUB_COLUMNS), slug: slug || null };
        return String((await run(supabase.from('clubs').insert(row).select('id').single())).id);
    });

export const updateClub = async (clubId: string, clubData: Partial<DBClub>): Promise<boolean> =>
    (await attempt('update club', () =>
        runOnRows(supabase.from('clubs').update(toRow(clubData, CLUB_COLUMNS)).eq('id', clubId).select('id'))
    )).success;

export const updateClubImage = async (clubId: string, imageUrl: string): Promise<Result> =>
    (await updateClub(clubId, { image: imageUrl })) ? { success: true } : { success: false, error: 'Failed to update club image' };

export const deleteClub = async (clubId: string): Promise<boolean> =>
    (await attempt('delete club', () => runOnRows(supabase.from('clubs').delete().eq('id', clubId).select('id')))).success;

export const toggleClubLike = async (userId: string, clubId: string, isLiked: boolean): Promise<boolean> =>
    (await attempt('change like', () =>
        isLiked
            ? run(supabase.from('user_liked_clubs').delete().match({ user_id: userId, club_id: clubId }))
            : run(supabase.from('user_liked_clubs').upsert({ user_id: userId, club_id: clubId }, { ignoreDuplicates: true }))
    )).success;

// ==================== CLUB OFFICERS ====================

/** Gives someone an officer position, adding them to the club first if needed. */
const assignOfficer = (email: string, name: string, clubId: string, title: string): Promise<Result> =>
    attempt(`assign ${title}`, async () => {
        const address = email.trim().toLowerCase();
        if (!COLLEGE_EMAIL.test(address)) throw new Error('Only @walchandsangli.ac.in email addresses are allowed');
        const position = { role: title, board_type: 'main', permission_role: null };
        const current = await run(
            supabase.from('club_members').select('id').match({ club_id: clubId, email: address, is_current: true })
        );
        if (current.length > 0) {
            await runOnRows(supabase.from('club_members').update(position).eq('id', current[0].id).select('id'));
        } else {
            await run(supabase.from('club_members').insert({ ...position, club_id: clubId, email: address, name: name.trim() }));
        }
    }, 'This person already has an entry for this year.');

export const createClubSecretary = (email: string, name: string, clubId: string) =>
    assignOfficer(email, name, clubId, 'Secretary');
export const createClubPresident = (email: string, name: string, clubId: string) =>
    assignOfficer(email, name, clubId, 'President');
export const createClubTreasurer = (email: string, name: string, clubId: string) =>
    assignOfficer(email, name, clubId, 'Treasurer');
export const createClubAdvisor = (email: string, name: string, clubId: string) =>
    assignOfficer(email, name, clubId, 'Advisor');

/** Takes the position away from the officer shown on the club, or from the given email. They stay an ordinary member. */
export const removeClubOfficer = (clubId: string, role: OfficerKind, email?: string): Promise<Result> =>
    attempt(`remove ${role}`, async () => {
        const officer = (await loadOfficers(clubId)).find(
            (o) => officerKind(o) === role && (!email || o.email === email.toLowerCase())
        );
        if (!officer) throw new Error(`This club has no ${role}.`);
        await runOnRows(
            supabase
                .from('club_members')
                .update({ role: 'Member', board_type: 'member', permission_role: null })
                .eq('id', officer.id)
                .select('id')
        );
    });

export const getAllClubOfficers = (): Promise<Record<string, ClubMember[]>> =>
    load('club officers', {}, async () => {
        const byClub: Record<string, ClubMember[]> = {};
        for (const officer of await loadOfficers()) (byClub[officer.club_id] ??= []).push(toMember(officer));
        return byClub;
    });

// ==================== CLUB MEMBERS ====================

const MEMBER_COLUMNS = {
    name: 'name',
    email: 'email',
    role: 'role',
    boardType: 'board_type',
    academicYear: 'academic_year',
    joinedAt: 'joined_at',
    permissionRole: 'permission_role',
};
const VISITOR_MEMBER_COLUMNS = 'id, club_id, name, role, board_type, academic_year, profile_image, joined_at, term_year, is_current';

const toMember = (row: any): ClubMember => ({
    id: String(row.id),
    userId: str(row.user_id),
    name: row.name,
    email: row.email || '',
    role: row.role,
    boardType: row.board_type,
    academicYear: row.academic_year,
    profileImage: row.profile_image,
    joinedAt: row.joined_at,
    termYear: row.term_year,
    isCurrent: row.is_current,
    permissionRole: row.permission_role ?? null,
});

/** This year's members, or everyone listed for the given year. */
export const getClubMembers = (clubId: string, termYear?: string): Promise<ClubMember[]> =>
    load('club members', [], async () => {
        const columns = (await sessionUser()) ? '*' : VISITOR_MEMBER_COLUMNS;
        const query = supabase.from('club_members').select(columns).eq('club_id', clubId).order('name');
        const rows: any[] = await run(termYear ? query.eq('term_year', termYear) : query.eq('is_current', true));
        return rows.map(toMember);
    });

export const addClubMember = async (
    clubId: string,
    memberData: Omit<ClubMember, 'id'>
): Promise<Result & { memberId?: string }> => {
    let memberId: string | undefined;
    const result = await attempt('add member', async () => {
        const row = { ...toRow(memberData, MEMBER_COLUMNS), club_id: clubId };
        memberId = String((await run(supabase.from('club_members').insert(row).select('id').single())).id);
    }, 'This person is already in the club.');
    return { ...result, memberId };
};

export const updateClubMember = async (_clubId: string, memberId: string, updates: Partial<ClubMember>): Promise<boolean> =>
    (await attempt('update member', () =>
        runOnRows(supabase.from('club_members').update(toRow(updates, MEMBER_COLUMNS)).eq('id', memberId).select('id'))
    )).success;

export const removeClubMember = async (_clubId: string, memberId: string): Promise<boolean> =>
    (await attempt('remove member', () => run(supabase.rpc('remove_club_member', { p_member_id: memberId })))).success;

export interface ImportRow {
    name: string;
    email: string;
    role: string;
    boardType?: string;
    academicYear?: string;
    joinedAt?: string;
}

export interface ImportSummary {
    added: number;
    updated: number;
    failed: { row: number; email: string | null; error: string }[];
}

export const importClubMembers = (clubId: string, rows: ImportRow[]): Promise<ImportSummary> =>
    run(
        supabase.rpc('import_members', {
            p_club_id: clubId,
            p_rows: rows.map((row) => toRow(row, MEMBER_COLUMNS)),
        })
    );

/** Years the club has members for, oldest first. */
export const getClubTerms = (clubId: string): Promise<string[]> =>
    load('club years', [], async () => {
        const [club, members] = await Promise.all([
            run(supabase.from('clubs').select('current_term').eq('id', clubId).single()),
            run(supabase.from('club_members').select('term_year').eq('club_id', clubId).eq('is_current', false)),
        ]);
        return [...new Set([club.current_term, ...members.map((m) => m.term_year)])].sort();
    });

export const handoverClubToNewYear = (
    clubId: string,
    body: {
        newTermYear: string;
        newPresidentEmail: string;
        newSecretaryEmail?: string;
        newTreasurerEmail?: string;
        newPresidentRoleTitle?: string;
    }
): Promise<Result> =>
    attempt('hand over the club', () =>
        run(
            supabase.rpc('handover_club', {
                p_club_id: clubId,
                p_new_term: body.newTermYear,
                p_president_email: body.newPresidentEmail,
                p_secretary_email: body.newSecretaryEmail || null,
                p_treasurer_email: body.newTreasurerEmail || null,
                p_president_title: body.newPresidentRoleTitle || 'President',
            })
        )
    );

/** Moves members, including ones from past years, to a board of the current year. */
export const promoteClubMembers = async (
    clubId: string,
    body: { memberIds: string[]; targetBoardType: ClubMember['boardType']; targetTermYear?: string }
): Promise<Result & { promotedCount?: number }> => {
    let promotedCount: number | undefined;
    const result = await attempt('promote members', async () => {
        const { current_term } = await run(supabase.from('clubs').select('current_term').eq('id', clubId).single());
        if (body.targetTermYear && body.targetTermYear !== current_term) {
            throw new Error(`Members can only be promoted within ${current_term}. Use Handover to start a new year.`);
        }
        const members = await run(
            supabase.from('club_members').select('email, name, role, academic_year').eq('club_id', clubId).in('id', body.memberIds)
        );
        promotedCount = await run(
            supabase.rpc('promote_members', {
                p_club_id: clubId,
                p_members: members.map((m) => ({ ...m, board_type: body.targetBoardType })),
            })
        );
    });
    return { ...result, promotedCount };
};

/** The signed-in person's own current clubs. */
export const getUserMemberships = (): Promise<ClubMembership[]> =>
    load('your clubs', [], async () => (await loadAccount())?.memberships ?? []);

/** Every club someone is or was in. Only for signed-in people. */
export const getMemberProfileMemberships = (email: string): Promise<any[]> =>
    load('member clubs', [], async () => {
        const rows = await run(
            supabase
                .from('club_members')
                .select('*, clubs(name, image, slug)')
                .eq('email', email.toLowerCase())
                .order('joined_at', { ascending: false })
        );
        return rows.map((row) => ({
            ...toMember(row),
            clubId: String(row.club_id),
            clubName: row.clubs.name,
            clubImage: row.clubs.image,
            clubSlug: row.clubs.slug || '',
        }));
    });

// ==================== PROFILE ====================

const toProfile = (row: any) => ({
    id: row.id,
    email: row.email,
    name: row.name,
    bio: row.bio,
    profileImage: row.profile_image,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
});

export const getUserProfile = (userId: string): Promise<DBUser | null> =>
    load('profile', null, async () => {
        const row = await run(supabase.from('profiles').select('*').eq('id', userId).maybeSingle());
        return row ? (toProfile(row) as unknown as DBUser) : null;
    });

export const updateUserProfile = (
    userId: string,
    profileData: { name?: string; bio?: string; profileImage?: string }
): Promise<Result> =>
    attempt('update profile', () =>
        runOnRows(
            supabase
                .from('profiles')
                .update(toRow(profileData, { name: 'name', bio: 'bio', profileImage: 'profile_image' }))
                .eq('id', userId)
                .select('id')
        )
    );

// ==================== MESSAGES ====================

/** Pass this instead of a club id to reach the presidents of all clubs. */
export const ALL_PRESIDENTS = 'GLOBAL_PRESIDENTS';

export const createClubMessage = async (clubId: string, message: { title: string; body: string }): Promise<boolean> =>
    (await attempt('send message', () =>
        run(
            supabase.from('club_messages').insert({
                club_id: clubId === ALL_PRESIDENTS ? null : clubId,
                title: message.title,
                body: message.body,
            })
        )
    )).success;

/** Newest first. */
export const getClubMessages = (clubId: string): Promise<ClubMessage[]> =>
    load('messages', [], async () => {
        const query = supabase
            .from('club_messages')
            .select('*, clubs(name)')
            .order('created_at', { ascending: false })
            .limit(50);
        const rows: any[] = await run(clubId === ALL_PRESIDENTS ? query.is('club_id', null) : query.eq('club_id', clubId));
        return rows.map((row) => ({
            id: String(row.id),
            clubId,
            clubName: row.clubs?.name ?? 'All presidents',
            senderId: row.sender_id || '',
            senderName: row.sender_name,
            senderRole: row.sender_role,
            title: row.title,
            body: row.body,
            createdAt: row.created_at,
        }));
    });

// ==================== POSTS ====================

const POST_COLUMNS = {
    type: 'type',
    status: 'status',
    visibility: 'visibility',
    title: 'title',
    content: 'content',
    image: 'image',
    coverImage: 'cover_image',
    date: 'event_date',
    time: 'time',
    timeFrom: 'time_from',
    timeTo: 'time_to',
    location: 'location',
    locationType: 'location_type',
    locationUrl: 'location_url',
    registrationStart: 'registration_start',
    registrationStartTime: 'registration_start_time',
    registrationEnd: 'registration_end',
    registrationEndTime: 'registration_end_time',
    registrationLink: 'registration_link',
    eventWhatsappLink: 'event_whatsapp_link',
    totalSessions: 'total_sessions',
    relatedEventId: 'related_event_id',
    relatedEventTitle: 'related_event_title',
};
const EMPTY_MEANS_NONE = ['event_date', 'registration_start', 'registration_end', 'related_event_id'];

const toPostRow = (post: Partial<DBPost>) => {
    const row = toRow(post, POST_COLUMNS);
    for (const column of EMPTY_MEANS_NONE) if (row[column] === '') row[column] = null;
    return row;
};

const toAttachment = (row: any): Attachment => ({
    url: row.url,
    publicId: row.public_id || '',
    type: row.type,
    label: row.label ?? undefined,
});

const toPost = (row: any): DBPost => {
    const files = (kind: string) =>
        (row.post_attachments as any[]).filter((a) => a.kind === kind).sort((a, b) => a.sort_order - b.sort_order || a.id - b.id);
    // Missing for people who may not see budgets, reports and organiser details.
    const details = row.post_private ?? {};
    return {
        id: String(row.id),
        title: row.title,
        content: row.content,
        clubId: String(row.club_id),
        clubName: row.clubs.name,
        clubImage: row.clubs.image,
        authorId: row.author_id || '',
        authorName: row.author_name || '',
        type: row.type,
        status: row.status,
        visibility: row.visibility,
        date: row.event_date ?? undefined,
        time: row.time ?? undefined,
        timeFrom: row.time_from ?? undefined,
        timeTo: row.time_to ?? undefined,
        location: row.location ?? undefined,
        locationType: row.location_type,
        locationUrl: row.location_url ?? undefined,
        rsvps: row.rsvp_count,
        registrationStart: row.registration_start ?? undefined,
        registrationStartTime: row.registration_start_time ?? undefined,
        registrationEnd: row.registration_end ?? undefined,
        registrationEndTime: row.registration_end_time ?? undefined,
        coverImage: row.cover_image,
        image: row.image,
        registrationLink: row.registration_link ?? undefined,
        eventWhatsappLink: row.event_whatsapp_link ?? undefined,
        totalSessions: row.total_sessions,
        attachments: files('attachment').map(toAttachment),
        eventPhotos: files('event_photo').map(toAttachment),
        descriptionImages: files('description_image').map((a) => a.url),
        relatedEventId: str(row.related_event_id),
        relatedEventTitle: row.related_event_title ?? undefined,
        approvedByName: row.approved_by_name ?? undefined,
        approvedAt: row.approved_at ?? undefined,
        eventManagerEmail: details.event_manager_email ?? undefined,
        responseSpreadsheetUrl: details.response_spreadsheet_url ?? undefined,
        certificateTemplate: details.certificate_template ?? undefined,
        budgetImage: details.budget_image ?? undefined,
        budgetVerified: details.budget_verified ?? false,
        budgetVerifiedBy: details.budget_verified_by ?? undefined,
        budgetVerifiedAt: details.budget_verified_at ?? undefined,
        reportUrl: details.report_url ?? undefined,
        reportFilename: details.report_filename ?? undefined,
        reportSubmittedByName: details.report_submitted_by_name ?? undefined,
        reportSubmittedAt: details.report_submitted_at ?? undefined,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
    };
};

/** The newest posts this person may see, sorted by event date. */
export const getPosts = (): Promise<DBPost[]> =>
    load('posts', [], async () => {
        const columns = '*, clubs(name, image), post_attachments(*)';
        const rows: any[] = await run(
            supabase
                .from('posts')
                .select((await sessionUser()) ? `${columns}, post_private(*)` : columns)
                .order('created_at', { ascending: false })
                .limit(POSTS_LOADED)
        );
        return rows.map(toPost).sort((a, b) => (a.date || '').localeCompare(b.date || ''));
    });

const FILE_KINDS = { attachments: 'attachment', eventPhotos: 'event_photo', descriptionImages: 'description_image' } as const;

const addFiles = async (postId: string, kind: string, files: (Attachment | string)[]) => {
    if (files.length === 0) return;
    await run(
        supabase.from('post_attachments').insert(
            files.map((file, index) => {
                const item: Partial<Attachment> = typeof file === 'string' ? { url: file } : file;
                return {
                    post_id: postId,
                    kind,
                    url: item.url,
                    public_id: item.publicId || null,
                    type: item.type || 'image',
                    label: item.label || null,
                    sort_order: index,
                };
            })
        )
    );
};

/** Saves the photos and files that are part of `post`. With `replace`, each given list replaces the saved one. */
const saveFiles = async (postId: string, post: Partial<DBPost>, replace: boolean) => {
    for (const [field, kind] of Object.entries(FILE_KINDS)) {
        const files = post[field as keyof typeof FILE_KINDS];
        if (!files) continue;
        const old = replace
            ? await run(supabase.from('post_attachments').select('id').match({ post_id: postId, kind }))
            : [];
        // Add before removing, so a failed save never loses what was there.
        await addFiles(postId, kind, files);
        if (old.length > 0) await runOnRows(supabase.from('post_attachments').delete().in('id', old.map((f) => f.id)).select('id'));
    }
};

/** Saves the event manager and response sheet, only when one of them changed: fewer people may change these. */
const saveOrganiser = async (postId: string, post: Partial<DBPost>) => {
    if (post.eventManagerEmail === undefined && post.responseSpreadsheetUrl === undefined) return;
    const saved = await run(
        supabase.from('post_private').select('event_manager_email, response_spreadsheet_url').eq('post_id', postId).maybeSingle()
    ) as any;
    const before = [saved?.event_manager_email || '', saved?.response_spreadsheet_url || ''];
    const after = [
        (post.eventManagerEmail ?? before[0]).trim().toLowerCase(),
        (post.responseSpreadsheetUrl ?? before[1]).trim(),
    ];
    if (after[0] === before[0] && after[1] === before[1]) return;
    await run(supabase.rpc('set_event_organiser', { p_post_id: postId, p_manager_email: after[0], p_spreadsheet_url: after[1] }));
};

/** Publishes a post. The database notifies people, and keeps posts by executive members as drafts. */
export const createPost = async (
    postData: Omit<DBPost, 'id' | 'createdAt' | 'updatedAt' | 'likes' | 'rsvps' | 'clubName' | 'authorId' | 'authorName'>
): Promise<Result & { postId?: string }> => {
    let postId: string | undefined;
    const result = await attempt('create post', async () => {
        const row = { ...toPostRow(postData), club_id: postData.clubId };
        postId = String((await run(supabase.from('posts').insert(row).select('id').single())).id);
    });
    if (!postId) return result;
    const id = postId;
    const extras = await attempt('save the post details', async () => {
        await saveOrganiser(id, postData);
        await saveFiles(id, postData, false);
    });
    return extras.success
        ? { success: true, postId }
        : { success: false, postId, error: `The post was created, but some details were not saved: ${extras.error}` };
};

export const updatePost = (postId: string, postData: Partial<DBPost>): Promise<Result> =>
    attempt('update post', async () => {
        await saveOrganiser(postId, postData);
        await saveFiles(postId, postData, true);
        const row = toPostRow(postData);
        if (Object.keys(row).length > 0) {
            await runOnRows(supabase.from('posts').update(row).eq('id', postId).select('id'));
        }
    });

export const approvePost = (postId: string): Promise<Result> =>
    attempt('approve post', () =>
        runOnRows(supabase.from('posts').update({ status: 'published' }).eq('id', postId).eq('status', 'draft').select('id'))
    );

export const deletePost = async (postId: string): Promise<boolean> =>
    (await attempt('delete post', () => runOnRows(supabase.from('posts').delete().eq('id', postId).select('id')))).success;

export interface EventCollision {
    title: string;
    time: string;
    clubName: string;
}

/** Events that day starting within 30 minutes of the given 24-hour time. */
export const checkEventTimeCollision = (date: string, startTime: string): Promise<EventCollision[]> =>
    load('events on that day', [], async () => {
        if (!startTime) return [];
        const [hours, minutes] = startTime.split(':').map(Number);
        const start = hours * 60 + minutes;
        const events: any[] = await run(
            supabase.from('posts').select('title, time, clubs(name)').eq('type', 'event').eq('event_date', date).not('time', 'is', null)
        );
        return events
            .filter((event) => {
                const match = event.time.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)/i);
                if (!match) return false;
                const hour = (Number(match[1]) % 12) + (match[3].toUpperCase() === 'PM' ? 12 : 0);
                return Math.abs(start - (hour * 60 + Number(match[2]))) < 30;
            })
            .map((event) => ({ title: event.title, time: event.time, clubName: event.clubs.name }));
    });

// ==================== BUDGETS, REPORTS, CERTIFICATES ====================

export const updateEventBudget = async (eventId: string, budgetImage: string): Promise<boolean> =>
    (await attempt('save budget', () => run(supabase.rpc('set_budget', { p_post_id: eventId, p_image_url: budgetImage })))).success;

export const verifyEventBudget = async (eventId: string): Promise<boolean> =>
    (await attempt('verify budget', () => run(supabase.rpc('verify_budget', { p_post_id: eventId })))).success;

/** A null URL deletes the report. */
export const updateEventReport = async (eventId: string, reportUrl: string | null, reportFilename?: string): Promise<boolean> =>
    (await attempt('save report', () =>
        run(supabase.rpc('set_report', { p_post_id: eventId, p_url: reportUrl, p_filename: reportFilename ?? null }))
    )).success;

export const saveCertificateTemplate = async (
    eventId: string,
    templateUrl: string,
    namePosition: CertificateNamePosition
): Promise<boolean> =>
    (await attempt('save certificate template', () =>
        run(supabase.rpc('set_certificate_template', { p_post_id: eventId, p_template: { templateUrl, namePosition } }))
    )).success;

export const updateParticipantCertificate = async (_eventId: string, rsvpId: string, certificateUrl: string): Promise<boolean> =>
    (await attempt('save certificate', () =>
        run(supabase.rpc('set_certificate', { p_rsvp_id: rsvpId, p_url: certificateUrl }))
    )).success;

// ==================== REGISTRATIONS ====================

const toRSVP = (row: any): EventRSVP => {
    const sessions: number = row.posts?.total_sessions ?? 1;
    const sessionAttendance: NonNullable<EventRSVP['sessionAttendance']> = {};
    for (let n = 1; n <= sessions; n++) sessionAttendance[n] = 'pending';
    for (const s of row.rsvp_attendance) if (s.session_number <= sessions) sessionAttendance[s.session_number] = s.status;
    const statuses = Object.values(sessionAttendance);
    return {
        id: String(row.id),
        eventId: String(row.event_id),
        name: row.name,
        email: row.email,
        rsvpedAt: row.rsvped_at,
        source: row.source,
        certificateUrl: row.certificate_url ?? undefined,
        sessionAttendance,
        attendance: statuses.every((s) => s === 'present') ? 'present' : statuses.includes('absent') ? 'absent' : 'pending',
    };
};

const RSVP_COLUMNS = '*, rsvp_attendance(session_number, status), posts(total_sessions)';

/** The signed-in person's own registrations. */
export const getUserRSVPs = (): Promise<EventRSVP[]> =>
    load('your registrations', [], async () => {
        const email = (await sessionUser())?.email?.toLowerCase();
        if (!email) return [];
        const rows = await run(
            supabase.from('event_rsvps').select(RSVP_COLUMNS).eq('email', email).order('rsvped_at', { ascending: false })
        );
        return rows.map(toRSVP);
    });

export const getEventRSVPs = (eventId: string): Promise<EventRSVP[]> =>
    load('registrations', [], async () => {
        const rows = await run(
            supabase.from('event_rsvps').select(RSVP_COLUMNS).eq('event_id', eventId).order('rsvped_at', { ascending: false })
        );
        return rows.map(toRSVP);
    });

export const createEventRSVP = (eventId: string, name: string, email: string): Promise<Result> =>
    attempt('register', () => run(supabase.rpc('rsvp_to_event', { p_event_id: eventId, p_name: name, p_email: email })));

export const addEventParticipant = (
    eventId: string,
    name: string,
    email: string,
    source: 'manual' | 'import' = 'manual'
): Promise<Result> =>
    attempt('add participant', () =>
        run(
            supabase
                .from('event_rsvps')
                .insert({ event_id: eventId, name: name.trim(), email: email.trim().toLowerCase(), source })
        ), 'This person is already registered for this event.'
    );

export const deleteEventParticipant = async (_eventId: string, rsvpId: string): Promise<boolean> =>
    (await attempt('remove participant', () =>
        runOnRows(supabase.from('event_rsvps').delete().eq('id', rsvpId).select('id'))
    )).success;

export const updateParticipantAttendance = async (
    _eventId: string,
    rsvpId: string,
    status: 'present' | 'absent',
    session = 1
): Promise<boolean> =>
    (await attempt('mark attendance', () =>
        run(supabase.rpc('set_attendance', { p_rsvp_id: rsvpId, p_session: session, p_status: status }))
    )).success;

// ==================== INTERESTS ====================

/** Ids of the events the signed-in person bookmarked. */
export const getUserInterests = (): Promise<string[]> =>
    load('bookmarked events', [], async () =>
        (await run(supabase.from('event_interests').select('event_id'))).map((row) => String(row.event_id))
    );

export const addInterest = (postId: string): Promise<Result> =>
    attempt('bookmark event', async () =>
        run(
            supabase
                .from('event_interests')
                .upsert({ event_id: postId, user_id: await requireUserId() }, { ignoreDuplicates: true })
        )
    );

export const removeInterest = (postId: string): Promise<Result> =>
    attempt('remove bookmark', async () =>
        run(supabase.from('event_interests').delete().match({ event_id: postId, user_id: await requireUserId() }))
    );

// ==================== TASKS ====================

const TASK_COLUMNS = '*, task_assignees(email, name), clubs(name)';

const toTask = (row: any): DBTask => ({
    id: String(row.id),
    title: row.title,
    description: row.description,
    clubId: String(row.club_id),
    assignedTo: row.task_assignees.map((a: any) => a.name),
    assignedToEmails: row.task_assignees.map((a: any) => a.email),
    status: row.status,
    deadline: row.deadline ?? undefined,
    relatedEventId: str(row.related_event_id),
    relatedEventTitle: row.related_event_title,
    createdBy: row.created_by,
    createdById: row.created_by_id || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
});

export const getClubTasks = (clubId: string): Promise<DBTask[]> =>
    load('tasks', [], async () => {
        const rows = await run(
            supabase
                .from('tasks')
                .select(TASK_COLUMNS)
                .eq('club_id', clubId)
                .order('deadline', { ascending: true })
                .order('created_at', { ascending: false })
        );
        return rows.map(toTask);
    });

/** Tasks given to the signed-in person, in any club. */
export const getUserTasks = (): Promise<any[]> =>
    load('your tasks', [], async () => {
        const email = (await sessionUser())?.email?.toLowerCase();
        if (!email) return [];
        const rows = await run(
            supabase
                .from('tasks')
                .select(`${TASK_COLUMNS}, mine:task_assignees!inner(email)`)
                .eq('mine.email', email)
                .order('deadline', { ascending: true })
                .order('created_at', { ascending: false })
        );
        return rows.map((row: any) => ({
            ...toTask(row),
            clubName: row.clubs.name,
            eventTitle: row.related_event_title || 'General Task',
            eventId: str(row.related_event_id) ?? null,
        }));
    });

export const createClubTask = async (
    taskData: Omit<DBTask, 'id' | 'createdAt' | 'updatedAt' | 'createdBy' | 'createdById'>
): Promise<{ task: DBTask | null; error?: string }> => {
    let task: DBTask | null = null;
    const { error } = await attempt('create task', async () => {
        const id = await run(
            supabase.rpc('save_task', {
                p_task_id: null,
                p_club_id: taskData.clubId,
                p_task: {
                    title: taskData.title,
                    description: taskData.description,
                    status: taskData.status,
                    deadline: taskData.deadline,
                    related_event_id: taskData.relatedEventId,
                    related_event_title: taskData.relatedEventTitle,
                    assignees: taskData.assignedToEmails.map((email, i) => ({ email, name: taskData.assignedTo[i] })),
                },
            })
        );
        task = toTask(await run(supabase.from('tasks').select(TASK_COLUMNS).eq('id', id).single()));
    });
    return { task, error };
};

export const updateTaskStatus = (taskId: string, status: DBTask['status']): Promise<Result> =>
    attempt('update task', () => run(supabase.rpc('set_task_status', { p_task_id: taskId, p_status: status })));

export const deleteClubTask = async (taskId: string): Promise<boolean> =>
    (await attempt('delete task', () => runOnRows(supabase.from('tasks').delete().eq('id', taskId).select('id')))).success;

// ==================== NOTIFICATIONS ====================

/** Which of these the signed-in person has read arrives with them; visitors have no read marks. */
const latestNotifications = async (columns: string): Promise<any[]> =>
    run(
        supabase
            .from('notifications')
            .select((await sessionUser()) ? `${columns}, notification_reads(read_at)` : columns)
            .order('created_at', { ascending: false })
            .limit(NOTIFICATIONS_LOADED)
    );

const isRead = (row: any): boolean => (row.notification_reads?.length ?? 0) > 0;

export const getNotifications = (): Promise<DBNotification[]> =>
    load('notifications', [], async () =>
        (await latestNotifications('*')).map((row) => ({
            id: String(row.id),
            title: row.title,
            message: row.message,
            type: row.type,
            userId: str(row.user_id),
            clubId: str(row.club_id),
            relatedId: str(row.related_id),
            read: isRead(row),
            createdAt: row.created_at,
        }))
    );

export const getUnreadNotificationCount = (): Promise<number> =>
    load('unread count', 0, async () => (await latestNotifications('id')).filter((row) => !isRead(row)).length);

export const createNotification = (
    notification: Pick<DBNotification, 'title' | 'message' | 'type' | 'userId' | 'clubId' | 'relatedId'>
): Promise<string | null> =>
    load('the new notification', null, async () => {
        const row = {
            title: notification.title,
            message: notification.message,
            type: notification.type,
            user_id: notification.userId || null,
            club_id: notification.clubId || null,
            related_id: notification.relatedId || null,
        };
        return String((await run(supabase.from('notifications').insert(row).select('id').single())).id);
    });

export const deleteNotification = async (notificationId: string): Promise<boolean> =>
    (await attempt('delete notification', () =>
        runOnRows(supabase.from('notifications').delete().eq('id', notificationId).select('id'))
    )).success;

export const markNotificationAsRead = async (notificationId: string): Promise<boolean> => {
    const user = await sessionUser();
    if (!user) return false;
    return (await attempt('mark notification as read', () =>
        run(
            supabase
                .from('notification_reads')
                .upsert({ notification_id: notificationId, user_id: user.id }, { ignoreDuplicates: true })
        )
    )).success;
};

// ==================== TEACHERS ====================

const INVITE = 'invite:';

/** Teachers, and people an admin made a teacher who have not signed up yet. Admins only. */
export const getTeachers = (): Promise<User[]> =>
    load('teachers', [], async () => {
        const [teachers, invites] = await Promise.all([
            run(supabase.from('profiles').select('*, teacher_clubs(club_id)').eq('is_teacher', true).order('name')),
            run(supabase.from('teacher_invites').select('*').order('name')),
        ]);
        return [
            ...teachers.map((row) => ({
                ...toProfile(row),
                role: 'teacher' as const,
                managedClubs: row.teacher_clubs.map((c: any) => String(c.club_id)),
            })),
            ...invites.map((row) => ({
                id: INVITE + row.email,
                email: row.email,
                name: `${row.name} (not signed up yet)`,
                role: 'teacher' as const,
                managedClubs: [],
            })),
        ];
    });

export const assignTeacherRole = async (email: string, name: string): Promise<Result & { isNewUser?: boolean }> => {
    let isNewUser: boolean | undefined;
    const result = await attempt('assign teacher role', async () => {
        const address = email.trim().toLowerCase();
        if (!COLLEGE_EMAIL.test(address)) throw new Error('Only @walchandsangli.ac.in email addresses are allowed');
        isNewUser = (await run(supabase.from('profiles').select('id').eq('email', address))).length === 0;
        await run(supabase.rpc('set_teacher', { p_email: address, p_name: name, p_is_teacher: true }));
    });
    return { ...result, isNewUser };
};

export const removeTeacher = async (teacherId: string): Promise<boolean> =>
    (await attempt('remove teacher', async () => {
        const email = teacherId.startsWith(INVITE)
            ? teacherId.slice(INVITE.length)
            : (await run(supabase.from('profiles').select('email').eq('id', teacherId).single())).email;
        await run(supabase.rpc('set_teacher', { p_email: email, p_name: '', p_is_teacher: false }));
    })).success;

const myTeacherClubIds = async (): Promise<string[]> =>
    (await run(supabase.from('teacher_clubs').select('club_id').eq('user_id', await requireUserId()))).map((row) =>
        String(row.club_id)
    );

/** Clubs the signed-in teacher follows. */
export const getTeacherClubs = (): Promise<DBClub[]> =>
    load('teacher clubs', [], async () => {
        const [ids, clubs] = await Promise.all([myTeacherClubIds(), getClubs()]);
        return clubs.filter((club) => ids.includes(club.id!));
    });

export const addTeacherClub = (clubId: string): Promise<Result> =>
    attempt('add club', async () =>
        run(supabase.from('teacher_clubs').insert({ user_id: await requireUserId(), club_id: clubId })),
        'This club is already on your dashboard.'
    );

export const removeTeacherClub = (clubId: string): Promise<Result> =>
    attempt('remove club', async () =>
        run(supabase.from('teacher_clubs').delete().match({ user_id: await requireUserId(), club_id: clubId }))
    );

export interface TeacherReport {
    id: string;
    eventId: string;
    eventTitle: string;
    eventDate: string;
    clubId: string;
    clubName: string;
    reportUrl: string;
    reportFilename?: string | null;
    reportSubmittedByName: string;
    reportSubmittedAt: Date;
}

/** Event reports: all of them for admins, otherwise from clubs the person follows as a teacher or advises. */
export const getTeacherReports = (): Promise<TeacherReport[]> =>
    load('reports', [], async () => {
        const account = await loadAccount();
        if (!account) return [];
        let query = supabase
            .from('post_private')
            .select('post_id, report_url, report_filename, report_submitted_by_name, report_submitted_at, posts!inner(title, event_date, club_id, clubs(name))')
            .not('report_url', 'is', null)
            .order('report_submitted_at', { ascending: false });
        if (!account.user.roles?.includes('admin')) {
            const advised = account.memberships.filter((m) => m.officerRole === 'advisor').map((m) => m.clubId);
            query = query.in('posts.club_id', [...advised, ...(await myTeacherClubIds())]);
        }
        const rows: any[] = await run(query);
        return rows.map((row) => ({
            id: String(row.post_id),
            eventId: String(row.post_id),
            eventTitle: row.posts.title,
            eventDate: row.posts.event_date,
            clubId: String(row.posts.club_id),
            clubName: row.posts.clubs.name,
            reportUrl: row.report_url,
            reportFilename: row.report_filename,
            reportSubmittedByName: row.report_submitted_by_name,
            reportSubmittedAt: row.report_submitted_at,
        }));
    });
