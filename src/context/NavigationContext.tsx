import React, { createContext, useContext, useState, ReactNode, useEffect } from 'react';
import { Page } from '../types/page';
import { ClubMembership } from '../types/auth';
import { markNotificationAsRead } from '../lib/dbService';
import { useAuth } from './AuthContext';

interface NavigationContextType {
    currentPage: Page;
    previousPage: Page;
    selectedClub: string | null;
    selectedMember: any;
    selectedEvent: string | null;
    selectedPost: string | null;
    selectedNotification: any | null;
    selectedManagementEventId: string | null;
    isOpenedFromUrl: boolean;
    selectedMembership: ClubMembership | null;
    setSelectedMembership: (membership: ClubMembership | null) => void;
    navigateToPage: (page: Page, params?: Record<string, string>) => void;
    navigateToClub: (clubId: string, slug?: string) => void;
    navigateToMemberBoard: (member: any) => void;
    navigateToEvent: (eventId: string) => void;
    navigateToPost: (postId: string, returnTo?: { page: Page; params?: Record<string, string> }) => void;
    navigateToManagement: (eventId: string, returnTo?: { page: Page; params?: Record<string, string> }) => void;
    navigateToNotification: (notification: any) => Promise<void>;
    navigateBack: () => void;
    handleLogout: (logoutFn: () => Promise<void>) => Promise<void>;
    closeManagementTab: () => void;
}

const NavigationContext = createContext<NavigationContextType | undefined>(undefined);

export const useNavigation = () => {
    const context = useContext(NavigationContext);
    if (context === undefined) {
        throw new Error('useNavigation must be used within a NavigationProvider');
    }
    return context;
};

export const NavigationProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
    const { memberships } = useAuth(); // Get fresh memberships from AuthContext

    const [currentPage, setCurrentPage] = useState<Page>('home');
    const [previousPage, setPreviousPage] = useState<Page>('home');
    const [selectedClub, setSelectedClub] = useState<string | null>(null);
    const [selectedMember, setSelectedMember] = useState<any>(null);
    const [selectedEvent, setSelectedEvent] = useState<string | null>(null);
    const [selectedPost, setSelectedPost] = useState<string | null>(null);
    const [selectedNotification, setSelectedNotification] = useState<any | null>(null);
    const [selectedManagementEventId, setSelectedManagementEventId] = useState<string | null>(null);
    const [isOpenedFromUrl, setIsOpenedFromUrl] = useState(false);

    const [returnLocation, setReturnLocation] = useState<{ page: Page; params?: Record<string, string> } | null>(null);

    // Initialize selectedMembership from localStorage if available
    const [selectedMembership, setSelectedMembershipState] = useState<ClubMembership | null>(() => {
        try {
            const saved = localStorage.getItem('selectedMembership');
            return saved ? JSON.parse(saved) : null;
        } catch {
            return null;
        }
    });

    // Wrapper to persist selectedMembership to localStorage
    const setSelectedMembership = (membership: ClubMembership | null) => {
        setSelectedMembershipState(membership);
        if (membership) {
            localStorage.setItem('selectedMembership', JSON.stringify(membership));
        } else {
            localStorage.removeItem('selectedMembership');
        }
    };

    // Validate selectedMembership against fresh memberships from AuthContext
    useEffect(() => {
        if (!selectedMembership) return;

        // Check if the selected membership's club still exists in fresh data
        // User is valid if they have a membership for this club AND either:
        // - Their ClubMember role is an officer role, OR
        // - They have an officerRole (assigned by admin via Club's email fields)
        const officerRoles = ['secretary', 'president', 'treasurer', 'advisor'];
        const clubMembership = memberships.find(m => m.clubId === selectedMembership.clubId);
        const isValid = clubMembership && (
            officerRoles.includes(clubMembership.role?.toLowerCase()) || clubMembership.officerRole
        );

        if (!isValid) {
            console.warn('Selected membership is no longer valid. Clearing cached data.');
            setSelectedMembership(null);

            // If user is on an officer dashboard, redirect to home
            if (['clubSecretaryDashboard', 'advisorDashboard'].includes(currentPage)) {
                setCurrentPage('home');
            }
        }
    }, [memberships, selectedMembership, currentPage]);

    // Helper to update URL without reload
    const updateUrl = (page: Page, params?: Record<string, string>) => {
        const url = new URL(window.location.href);
        url.search = ''; // Clear existing params
        url.searchParams.set('page', page);
        if (params) {
            Object.entries(params).forEach(([key, value]) => {
                if (value) url.searchParams.set(key, value);
            });
        }
        // Use pushState to add to history stack, allowing browser back button to work
        window.history.pushState({}, '', url.toString());
    };

    const handleUrlChange = () => {
        const params = new URLSearchParams(window.location.search);
        const pageParam = params.get('page') as Page | null;
        const eventIdParam = params.get('eventId');
        const clubIdParam = params.get('clubId');
        const postIdParam = params.get('postId');

        if (pageParam === 'eventManagement' && eventIdParam) {
            setSelectedManagementEventId(eventIdParam);
            setCurrentPage('eventManagement');
            // Only set isOpenedFromUrl on initial load, not on popstate
        } else if (pageParam === 'resetPassword') {
            setCurrentPage('resetPassword');
        } else if (pageParam === 'signUp' || (pageParam as string) === 'signup') {
            setCurrentPage('signUp');
        } else if (pageParam === 'club' && clubIdParam) {
            setSelectedClub(clubIdParam);
            setCurrentPage('club');
        } else if (pageParam === 'post' && postIdParam) {
            setSelectedPost(postIdParam);
            setCurrentPage('post');
        } else if (pageParam === 'event' && postIdParam) {
            setSelectedEvent(postIdParam);
            setCurrentPage('event');
        } else if (pageParam && ['home', 'dashboard', 'events', 'announcements', 'calendar', 'about', 'notifications', 'userProfile', 'adminDashboard', 'clubSecretaryDashboard', 'studentDashboard', 'advisorDashboard', 'login'].includes(pageParam)) {
            setCurrentPage(pageParam);
            setSelectedClub(null);
            setSelectedMember(null);
            setSelectedEvent(null);
            setSelectedPost(null);
            setSelectedNotification(null);
            setSelectedManagementEventId(null);
        } else {
            // Default to home if no page param (e.g. root url)
            setCurrentPage('home');
            setSelectedClub(null);
            setSelectedMember(null);
            setSelectedEvent(null);
            setSelectedPost(null);
            setSelectedNotification(null);
            setSelectedManagementEventId(null);
        }
    };

    // Initialize from URL on mount and listen for popstate (browser back/forward)
    useEffect(() => {
        // Handle initial load
        handleUrlChange();

        // Check for opening context on initial load only
        const params = new URLSearchParams(window.location.search);
        if (params.get('page') === 'eventManagement' || params.get('page') === 'resetPassword') {
            setIsOpenedFromUrl(true);
        }

        // Add listener for browser navigation
        window.addEventListener('popstate', handleUrlChange);

        return () => {
            window.removeEventListener('popstate', handleUrlChange);
        };
    }, []);

    // Automatically scroll to the top on page changes (fixes opening pages at footer)
    useEffect(() => {
        window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    }, [currentPage, selectedClub, selectedEvent, selectedPost, selectedManagementEventId]);

    const navigateToPage = (page: Page, params?: Record<string, string>) => {
        const currentUrl = new URL(window.location.href);
        const hasParamChanges = params
            ? Object.entries(params).some(([k, v]) => currentUrl.searchParams.get(k) !== v)
            : Array.from(currentUrl.searchParams.keys()).some(k => k !== 'page');

        // If already on the requested page with no new/changed params, smoothly scroll to top and avoid pushing duplicate history
        if (page === currentPage && !hasParamChanges) {
            window.scrollTo({ top: 0, behavior: 'smooth' });
            return;
        }

        setPreviousPage(currentPage);
        setCurrentPage(page);
        if (page !== 'club' && page !== 'memberBoard' && page !== 'event' && page !== 'post' && page !== 'eventManagement' && page !== 'notification') {
            setSelectedClub(null);
            setSelectedMember(null);
            setSelectedEvent(null);
            setSelectedPost(null);
            setSelectedNotification(null);
            setSelectedManagementEventId(null);
        }
        // Update URL for main pages
        if (['home', 'dashboard', 'events', 'announcements', 'calendar', 'about', 'notifications', 'userProfile', 'adminDashboard', 'clubSecretaryDashboard', 'studentDashboard', 'advisorDashboard', 'login', 'signUp'].includes(page)) {
            updateUrl(page, params);
        }
    };

    const navigateToClub = (clubId: string, slug?: string) => {
        if (currentPage === 'club' && selectedClub === clubId) {
            window.scrollTo({ top: 0, behavior: 'smooth' });
            return;
        }
        setPreviousPage(currentPage);
        setSelectedClub(clubId); // Internal state uses ID (or slug if that's all we have)
        setCurrentPage('club');
        updateUrl('club', { clubId: slug || clubId });
    };

    const navigateToMemberBoard = (member: any) => {
        setPreviousPage(currentPage);
        setSelectedMember(member);
        setCurrentPage('memberBoard');
        // MemberBoard doesn't persist to URL (complex object)
    };

    const navigateToEvent = (eventId: string) => {
        if (currentPage === 'event' && selectedEvent === eventId) {
            window.scrollTo({ top: 0, behavior: 'smooth' });
            return;
        }
        setPreviousPage(currentPage);
        setSelectedEvent(eventId);
        setCurrentPage('event');
        updateUrl('event', { postId: eventId });
    };

    const navigateToPost = (postId: string, returnTo?: { page: Page; params?: Record<string, string> }) => {
        if (currentPage === 'post' && selectedPost === postId) {
            window.scrollTo({ top: 0, behavior: 'smooth' });
            return;
        }
        setPreviousPage(currentPage);
        if (returnTo) {
            setReturnLocation(returnTo);
        }
        setSelectedPost(postId);
        setCurrentPage('post');
        updateUrl('post', { postId });
    };

    const navigateToManagement = (eventId: string, returnTo?: { page: Page; params?: Record<string, string> }) => {
        setPreviousPage(currentPage);
        if (returnTo) {
            setReturnLocation(returnTo);
        }
        setSelectedManagementEventId(eventId);
        setCurrentPage('eventManagement');
        updateUrl('eventManagement', { eventId });
    };

    const closeManagementTab = () => {
        if (isOpenedFromUrl) {
            // If opened from URL (new tab), close the tab
            window.close();
            // Fallback: if window.close() doesn't work (browser security), navigate to home
            // Clear URL params and go to home
            window.history.replaceState({}, '', window.location.origin);
            setCurrentPage('home');
            setSelectedManagementEventId(null);
            setIsOpenedFromUrl(false);
        } else if (returnLocation) {
            // Restore contextual location
            navigateToPage(returnLocation.page, returnLocation.params);
            setReturnLocation(null);
        } else {
            // Default fallback
            navigateToPage(previousPage);
        }
    };

    const navigateToNotification = async (notification: any) => {
        setPreviousPage(currentPage);
        if (notification.id && !notification.read) {
            await markNotificationAsRead(notification.id);
        }
        setSelectedNotification(notification);
        setCurrentPage('notification');
    };

    const navigateBack = () => {
        if (returnLocation) {
            navigateToPage(returnLocation.page, returnLocation.params);
            setReturnLocation(null);
        } else if (window.history.state !== null || window.history.length > 1) {
            window.history.back();
        } else {
            navigateToPage(previousPage && previousPage !== currentPage ? previousPage : 'home');
        }
    };

    const handleLogout = async (logoutFn: () => Promise<void>) => {
        await logoutFn();
        setSelectedMembership(null); // Clear membership on logout
        setCurrentPage('home');
    };

    return (
        <NavigationContext.Provider
            value={{
                currentPage,
                previousPage,
                selectedClub,
                selectedMember,
                selectedEvent,
                selectedPost,
                selectedNotification,
                selectedManagementEventId,
                isOpenedFromUrl,
                selectedMembership,
                setSelectedMembership,
                navigateToPage,
                navigateToClub,
                navigateToMemberBoard,
                navigateToEvent,
                navigateToPost,
                navigateToManagement,
                navigateToNotification,
                navigateBack,
                handleLogout,
                closeManagementTab,
            }}
        >
            {children}
        </NavigationContext.Provider>
    );
};
