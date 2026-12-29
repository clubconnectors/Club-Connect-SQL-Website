import { useState, useEffect } from 'react';
import { Users, Calendar, Archive, MapPin, Clock, MessageCircle, Instagram, Linkedin, Globe } from 'lucide-react';
import { DBClub, DBPost, ClubMember } from '../types/auth';
import { getPosts, getClubs, getClubMembers } from '../lib/dbService';
import { optimizeCloudinaryUrl } from '../lib/cloudinary';

interface ClubDetailProps {
  clubId: string;
  club?: DBClub; // Optional: allow passing full object if available
  onNavigateToPost: (postId: string) => void;
  onNavigateToMemberBoard: (club: any) => void;
}

export default function ClubDetail({ clubId, club: initialClub, onNavigateToPost, onNavigateToMemberBoard }: ClubDetailProps) {
  const [club, setClub] = useState<DBClub | null>(initialClub || null);
  const [posts, setPosts] = useState<DBPost[]>([]);
  const [members, setMembers] = useState<ClubMember[]>([]);
  const [postFilter, setPostFilter] = useState<'upcoming' | 'past'>('upcoming');
  const [isLoading, setIsLoading] = useState(!initialClub);
  const [isMembersLoading, setIsMembersLoading] = useState(true);

  useEffect(() => {
    const loadData = async () => {
      try {
        let currentClub = club;
        if (!currentClub) {
          const clubs = await getClubs();
          const foundClub = clubs.find(c => c.id === clubId);
          if (foundClub) {
            setClub(foundClub);
            currentClub = foundClub;
          }
        }

        const targetId = clubId || currentClub?.id;

        if (targetId) {
          // Fetch Posts & Members concurrently
          const [postsData, membersData] = await Promise.all([
            getPosts().catch(err => {
              console.error('Error loading posts:', err);
              return [] as DBPost[];
            }),
            getClubMembers(targetId).catch(err => {
              console.error('Error loading members:', err);
              return [] as ClubMember[];
            })
          ]);

          const clubPosts = postsData.filter(p => p.clubId === targetId);
          setPosts(clubPosts);
          setMembers(membersData);
        }
      } catch (error) {
        console.error('Error loading club data:', error);
      } finally {
        setIsLoading(false);
        setIsMembersLoading(false);
      }
    };
    loadData();
  }, [clubId, club?.id]);

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-10 h-10 border-4 border-[#002147] border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  if (!club) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p>Club not found.</p>
      </div>
    );
  }

  // Filter posts based on toggle
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const filteredPosts = posts.filter(post => {
    if (!post.date) return true; // Show if no date
    const parsedDate = new Date(post.date);
    if (isNaN(parsedDate.getTime())) return true;

    const isPast = parsedDate < today;
    return postFilter === 'upcoming' ? !isPast : isPast;
  });

  // Identify Officers from members list
  const officers = members.filter(m => {
    const roleLower = (m.role || '').toLowerCase();
    return ['president', 'secretary', 'treasurer', 'vice president', 'advisor', 'head', 'lead', 'coordinator'].some(r => roleLower.includes(r)) || m.boardType === 'main';
  });

  // Display officers: show matched officers, or fallback to first few members if no officers designated
  const displayOfficers = officers.length > 0 ? officers : members.slice(0, 3);


  return (
    <div className="max-w-7xl mx-auto px-4 py-8 md:px-6 md:py-12 relative overflow-hidden">
      {/* Background Environment */}
      <div className="fixed inset-0 pointer-events-none -z-10 bg-slate-50 dark:bg-slate-950 transition-colors duration-200">
        <div className="absolute top-[10%] left-[5%] w-1.5 h-1.5 bg-cyan-400/30 rounded-full animate-pulse"></div>
        <div className="absolute top-[40%] right-[10%] w-2.5 h-2.5 bg-purple-400/30 rounded-full animate-pulse delay-700"></div>
        <div className="absolute bottom-[20%] left-[15%] w-2 h-2 bg-blue-400/30 rounded-full animate-pulse delay-1000"></div>
      </div>

      {/* Club Header - Premium Box Style */}
      <div className="relative mb-6 md:mb-10 w-full">
        <div className="gradient-card p-6 md:p-10 relative overflow-hidden group min-h-[220px] md:min-h-[280px] flex items-center justify-center">


          <div className="relative z-10 w-full flex flex-col md:flex-row items-center justify-between gap-8 md:gap-12">
            <div className="flex-1 text-center md:text-left">
              <h1 className="text-4xl md:text-7xl font-bold text-slate-900 dark:text-white mb-4 leading-tight">
                {club.name.replace('WCE ', '')}
              </h1>
              <h2 className="text-xl md:text-2xl font-serif italic text-slate-600 dark:text-slate-300 max-w-3xl mx-auto md:mx-0">
                {club.name === 'WCE ACSES' ? 'Association of Computer Science and Engineering Students' : club.name}
              </h2>
              <p className="text-sm md:text-base text-slate-500 dark:text-slate-400 mt-4 max-w-lg mx-auto md:mx-0">
                Igniting Innovation & Excellence at Walchand College of Engineering
              </p>
            </div>

            {club.image && (
              <div className="relative shrink-0 w-32 h-32 md:w-48 md:h-48 rounded-2xl overflow-hidden shadow-2xl shadow-cyan-500/20 border border-white/20 bg-white/10 backdrop-blur-md p-4 flex items-center justify-center transform group-hover:scale-105 transition-transform duration-500">
                <img src={optimizeCloudinaryUrl(club.image, 400)} alt={club.name} className="w-full h-full object-contain drop-shadow-lg" />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Social Links Bar */}
      {(club.whatsappUrl || club.instagramUrl || club.linkedinUrl || club.websiteUrl) && (
        <div className="flex flex-wrap gap-3 mb-6">
          {club.whatsappUrl && (
            <a href={club.whatsappUrl} target="_blank" rel="noopener noreferrer"
              className="flex items-center gap-2 px-4 py-2 rounded-full bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 text-green-700 dark:text-green-400 text-sm font-medium hover:bg-green-100 dark:hover:bg-green-900/40 transition-all">
              <MessageCircle className="w-4 h-4" /> WhatsApp
            </a>
          )}
          {club.instagramUrl && (
            <a href={club.instagramUrl} target="_blank" rel="noopener noreferrer"
              className="flex items-center gap-2 px-4 py-2 rounded-full bg-pink-50 dark:bg-pink-900/20 border border-pink-200 dark:border-pink-800 text-pink-700 dark:text-pink-400 text-sm font-medium hover:bg-pink-100 dark:hover:bg-pink-900/40 transition-all">
              <Instagram className="w-4 h-4" /> Instagram
            </a>
          )}
          {club.linkedinUrl && (
            <a href={club.linkedinUrl} target="_blank" rel="noopener noreferrer"
              className="flex items-center gap-2 px-4 py-2 rounded-full bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-400 text-sm font-medium hover:bg-blue-100 dark:hover:bg-blue-900/40 transition-all">
              <Linkedin className="w-4 h-4" /> LinkedIn
            </a>
          )}
          {club.websiteUrl && (
            <a href={club.websiteUrl} target="_blank" rel="noopener noreferrer"
              className="flex items-center gap-2 px-4 py-2 rounded-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-700 transition-all">
              <Globe className="w-4 h-4" /> Website
            </a>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 md:gap-12 items-start">
        {/* Left Column: Content (About & Posts) */}
        <div className="lg:col-span-2 space-y-8">
          {/* About Section */}
          <div className="glass-card glass-card-hover rounded-2xl p-6 md:p-8 relative overflow-hidden">
            <h2 className="text-2xl font-serif font-bold text-slate-900 dark:text-white mb-6 border-l-4 border-[#002147] pl-4">About the Club</h2>
            <div className="prose dark:prose-invert max-w-none">
              <p className="text-slate-600 dark:text-slate-300 text-lg leading-relaxed mb-8">
                {club.description}
              </p>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-8">
                <div className="p-4 rounded-xl bg-blue-50 dark:bg-blue-900/20 border border-blue-100 dark:border-blue-800 flex items-center gap-4">
                  <div className="w-10 h-10 rounded-lg bg-[#002147] flex items-center justify-center text-white shrink-0">
                    <Users className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-xs uppercase font-bold text-slate-500 dark:text-slate-400">Members</p>
                    <p className="text-xl font-bold text-slate-900 dark:text-white">
                      {isMembersLoading ? (club.members ?? '...') : (members.length || club.members || 0)}
                    </p>
                  </div>
                </div>
                <div className="p-4 rounded-xl bg-blue-50 dark:bg-blue-900/20 border border-blue-100 dark:border-blue-800 flex items-center gap-4">
                  <div className="w-10 h-10 rounded-lg bg-blue-500 flex items-center justify-center text-white shrink-0">
                    <Calendar className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-xs uppercase font-bold text-slate-500 dark:text-slate-400">Events</p>
                    <p className="text-xl font-bold text-slate-900 dark:text-white">{posts.filter(p => p.type === 'event').length}</p>
                  </div>
                </div>
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-700 flex items-center gap-4">
                  <div className="w-10 h-10 rounded-lg bg-slate-200 dark:bg-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 shrink-0">
                    <MapPin className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-xs uppercase font-bold text-slate-500 dark:text-slate-400">Category</p>
                    <p className="text-xl font-bold text-slate-900 dark:text-white">
                      {club.category ? (club.category.charAt(0).toUpperCase() + club.category.slice(1)) : 'Technical'}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Posts Section */}
          <div className="glass-card glass-card-hover rounded-2xl p-6 md:p-8 relative overflow-hidden">
            <div className="flex items-center justify-between mb-8">
              <h2 className="text-2xl font-serif font-bold text-slate-900 dark:text-white flex items-center gap-3">
                <Calendar className="w-6 h-6 text-blue-500" />
                Posts & Events
              </h2>
              <div className="flex bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
                <button
                  onClick={() => setPostFilter('upcoming')}
                  className={`px-4 py-2 rounded-lg text-sm font-bold transition-all ${postFilter === 'upcoming' ? 'bg-[#002147] text-white shadow-md' : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'}`}
                >
                  Upcoming
                </button>
                <button
                  onClick={() => setPostFilter('past')}
                  className={`px-4 py-2 rounded-lg text-sm font-bold transition-all ${postFilter === 'past' ? 'bg-[#002147] text-white shadow-md' : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'}`}
                >
                  Past Events
                </button>
              </div>
            </div>

            <div className="space-y-4">
              {filteredPosts.length > 0 ? (
                filteredPosts.map(post => (
                  <div
                    key={post.id}
                    onClick={() => post.id && onNavigateToPost(post.id)}
                    className="group p-4 rounded-xl bg-white/50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-700 hover:border-blue-500 dark:hover:border-blue-500 transition-all cursor-pointer flex flex-col md:flex-row gap-6"
                  >
                    <div className="shrink-0 w-full md:w-48 h-32 rounded-lg overflow-hidden bg-slate-200">
                      <img src={post.coverImage ? optimizeCloudinaryUrl(post.coverImage, 600) : `https://source.unsplash.com/random/400x300?event,${post.id}`} alt={post.title} className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500" />
                    </div>
                    <div className="flex-1 py-1">
                      <div className="flex items-center gap-2 mb-2">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${post.type === 'event' ? 'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300' : 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300'}`}>
                          {post.type}
                        </span>
                        <span className="text-xs text-slate-400 flex items-center gap-1">
                          <Clock className="w-3 h-3" /> {post.date}
                        </span>
                      </div>
                      <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-2 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">{post.title}</h3>
                      <p className="text-sm text-slate-600 dark:text-slate-400 line-clamp-2">{post.content}</p>
                    </div>
                  </div>
                ))
              ) : (
                <div className="text-center py-12 border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-xl">
                  <Archive className="w-8 h-8 text-slate-300 mx-auto mb-3" />
                  <p className="text-slate-500">No {postFilter} posts found</p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right Sidebar: Member Board */}
        <div className="lg:col-span-1 space-y-6">
          <div className="glass-card glass-card-hover rounded-2xl p-6 md:p-8 relative overflow-hidden">
            <div className="flex items-center gap-4 mb-6">
              <div className="w-12 h-12 rounded-full bg-white p-2 shadow-sm">
                {club.image ? (
                  <img src={optimizeCloudinaryUrl(club.image, 120)} alt="Logo" className="w-full h-full object-contain" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center font-bold text-[#002147]">{(club.name || '').charAt(0)}</div>
                )}
              </div>
              <div>
                <h3 className="font-serif font-bold text-slate-900 dark:text-white text-lg leading-tight">{club.name.replace('WCE ', '')} - Member Board</h3>
              </div>
            </div>

            <p className="text-sm text-slate-500 dark:text-slate-400 mb-8">
              Meet the dedicated members who make {club.name.replace('WCE ', '')} thrive
            </p>

            <div className="space-y-4" id="tour-member-board">
              {isMembersLoading ? (
                [1, 2, 3].map((i) => (
                  <div key={i} className="flex items-center gap-4 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 animate-pulse">
                    <div className="w-10 h-10 rounded-full bg-slate-200 dark:bg-slate-700 shrink-0" />
                    <div className="flex-1 space-y-2">
                      <div className="h-4 bg-slate-200 dark:bg-slate-700 rounded w-24" />
                      <div className="h-3 bg-slate-200 dark:bg-slate-700 rounded w-16" />
                    </div>
                  </div>
                ))
              ) : displayOfficers.length > 0 ? (
                displayOfficers.map((member, idx) => (
                  <div key={member.id || idx} className="flex items-center gap-4 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 hover:bg-white hover:shadow-md transition-all">
                    {member.profileImage ? (
                      <img src={optimizeCloudinaryUrl(member.profileImage, 100)} alt={member.name} className="w-10 h-10 rounded-full object-cover shrink-0" />
                    ) : (
                      <div className="w-10 h-10 rounded-full bg-[#002147] text-white flex items-center justify-center font-bold text-sm shrink-0">
                        {(member.name || 'M').charAt(0).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-slate-900 dark:text-white text-sm truncate">{member.name}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{member.role}</p>
                    </div>
                  </div>
                ))
              ) : (
                <div className="text-center py-6 border border-dashed border-slate-200 dark:border-slate-700 rounded-xl">
                  <Users className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
                  <p className="text-sm font-medium text-slate-500 dark:text-slate-400">No board members listed yet</p>
                </div>
              )}
            </div>

            <button
              onClick={() => club && onNavigateToMemberBoard(club)}
              className="w-full mt-8 py-3 bg-[#002147] hover:bg-[#003366] text-white rounded-xl font-bold text-sm shadow-lg shadow-blue-900/20 transition-all transform hover:-translate-y-0.5"
            >
              VIEW FULL BOARD
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
