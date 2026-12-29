import React, { useEffect } from 'react';
import { 
  ArrowLeft,
  Linkedin, 
  Mail, 
  Github,
  Globe,
  Smartphone,
  Code2
} from 'lucide-react';
import { Page } from '../types/page';

interface AboutUsProps {
  onNavigate?: (page: Page) => void;
  onBack?: () => void;
}

interface TeamMember {
  name: string;
  role: string;
  degree: string;
  image: string;
  imageClasses: string;
  email: string;
  linkedin: string;
  github?: string;
}

export default function AboutUs({ onNavigate, onBack }: AboutUsProps) {
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, []);

  // Strict Sequence: Amish -> Shruti (middle) -> Om
  const team: TeamMember[] = [
    {
      name: "Amish Prabhu",
      role: "Database Administrator",
      degree: "B.Tech Computer Science & Engg.",
      image: "/team/amish.jpg",
      imageClasses: "scale-115 object-[center_25%]",
      email: "amishsprabhu@gmail.com",
      linkedin: "https://www.linkedin.com/in/amish-prabhu/",
      github: "https://github.com/AmishPrabhu"
    },
    {
      name: "Shruti Patil",
      role: "Frontend Developer",
      degree: "B.Tech Computer Science & Engg.",
      image: "/team/shruti.jpg",
      imageClasses: "scale-115 object-[center_38%]",
      email: "patilshruti2111@gmail.com",
      linkedin: "https://www.linkedin.com/in/shruti-patil-8aa456334/",
      github: "https://github.com/Shruti03-patil"
    },
    {
      name: "Om Kulkarni",
      role: "Backend Developer",
      degree: "B.Tech Computer Science & Engg.",
      image: "/team/om.jpg",
      imageClasses: "scale-110 object-[center_22%]",
      email: "godsire.om@gmail.com",
      linkedin: "https://www.linkedin.com/in/om-kulkarni20/",
      github: "https://github.com/Om-Godsire"
    }
  ];

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors duration-200 pb-20">
      
      {/* Main Content */}
      <main className="max-w-5xl mx-auto px-4 sm:px-6 pt-2 sm:pt-4 space-y-12 sm:space-y-16">
        
        {/* Back Button */}
        {onBack && (
          <div className="flex items-center -mb-6 sm:-mb-8">
            <button
              onClick={onBack}
              className="inline-flex items-center gap-2 text-slate-600 dark:text-slate-400 hover:text-[#002147] dark:hover:text-white transition-colors font-medium text-sm sm:text-base group cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4 sm:w-5 sm:h-5 transition-transform group-hover:-translate-x-1" />
              <span>Back</span>
            </button>
          </div>
        )}

        {/* ========================================================================= */}
        {/* 1. HERO HEADER                                                            */}
        {/* ========================================================================= */}
        <section className="text-center space-y-3.5 max-w-2xl mx-auto">
          <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold text-slate-900 dark:text-white tracking-tight leading-[1.15]">
            A small spark. A connected campus.
          </h1>

          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed font-normal">
            From a hackathon idea to a campus website and a mobile experience, Club-Connect brings the clubs and students of Walchand College of Engineering together.
          </p>

          {/* Campus Scope */}
          <div className="flex items-center justify-center gap-3 text-xs sm:text-sm text-slate-500 dark:text-slate-400 pt-1 font-medium">
            <span><strong className="text-slate-900 dark:text-white font-semibold">20+</strong> Clubs</span>
            <span className="text-slate-300 dark:text-slate-700">•</span>
            <span><strong className="text-slate-900 dark:text-white font-semibold">3,500+</strong> Students</span>
            <span className="text-slate-300 dark:text-slate-700">•</span>
            <span>WCE Sangli</span>
          </div>
        </section>

        {/* ========================================================================= */}
        {/* 2. THE THREE PHASES TIMELINE: CLEAN MONOCHROME CURVED WAVE                */}
        {/* ========================================================================= */}
        <section className="space-y-6">
          {/* Subheader Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 border-b border-slate-200/80 dark:border-slate-800 pb-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-900 dark:text-white">
              How We Got Here
            </span>
            <span className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              Three chapters. One campus community.
            </span>
          </div>

          {/* Timeline Wave & Columns */}
          <div className="relative pt-4 sm:pt-6">
            {/* Desktop Curved Wave SVG Line (Connects 01 -> 02 -> 03) */}
            <div className="hidden md:block absolute inset-x-0 top-3 h-28 pointer-events-none z-0">
              <svg 
                viewBox="0 0 1000 120" 
                preserveAspectRatio="none" 
                className="w-full h-full text-slate-300 dark:text-slate-700"
              >
                <path 
                  d="M 30 48 C 80 34, 125 26, 167 26 C 320 26, 347 82, 500 82 C 653 82, 680 26, 833 26 C 890 26, 930 36, 970 48" 
                  fill="none" 
                  stroke="currentColor" 
                  strokeWidth="2" 
                  strokeLinecap="round" 
                />
              </svg>
            </div>

            {/* 3 Columns Grid */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-8 sm:gap-10 relative z-10">

              {/* ----------------- PHASE 1: THE HACKATHON PROTOTYPE ----------------- */}
              <div className="flex flex-col">
                {/* Node 01 */}
                <div className="flex flex-col items-center text-center mb-4 md:mb-5">
                  <div className="w-12 h-12 rounded-full bg-slate-900 dark:bg-white text-white dark:text-slate-900 flex items-center justify-center font-bold text-sm sm:text-base shadow-sm border-4 border-slate-50 dark:border-slate-950 mb-2">
                    01
                  </div>
                  <span className="text-xs font-semibold tracking-wide text-slate-600 dark:text-slate-400">
                    Phase 1 <span className="text-slate-300 dark:text-slate-600 mx-1">•</span> The First Spark
                  </span>
                </div>

                {/* Content */}
                <div className="pt-2">
                  <div className="flex items-center gap-2 mb-2.5">
                    <Code2 className="w-5 h-5 text-slate-900 dark:text-white shrink-0" />
                    <h3 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
                      The Hackathon Prototype
                    </h3>
                  </div>

                  <div className="w-full h-px bg-slate-200/80 dark:bg-slate-800 mb-3.5" />

                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed font-normal">
                    Born at Techsprint 2k25 organized by GDG-WCE, where we built the initial prototype to replace scattered WhatsApp notices with a centralized event hub.
                  </p>
                </div>
              </div>

              {/* ----------------- PHASE 2: THE CAMPUS WEBSITE (DIPPED) ----------------- */}
              <div className="flex flex-col md:mt-14">
                {/* Node 02 */}
                <div className="flex flex-col items-center text-center mb-4 md:mb-5">
                  <div className="w-12 h-12 rounded-full bg-slate-900 dark:bg-white text-white dark:text-slate-900 flex items-center justify-center font-bold text-sm sm:text-base shadow-sm border-4 border-slate-50 dark:border-slate-950 mb-2">
                    02
                  </div>
                  <span className="text-xs font-semibold tracking-wide text-slate-600 dark:text-slate-400">
                    Phase 2 <span className="text-slate-300 dark:text-slate-600 mx-1">•</span> Centralizing Campus
                  </span>
                </div>

                {/* Content */}
                <div className="pt-2">
                  <div className="flex items-center gap-2 mb-2.5">
                    <Globe className="w-5 h-5 text-slate-900 dark:text-white shrink-0" />
                    <h3 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
                      The Campus Website
                    </h3>
                  </div>

                  <div className="w-full h-px bg-slate-200/80 dark:bg-slate-800 mb-3.5" />

                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed font-normal">
                    Refined through close feedback and guidance from club seniors and management, carefully crafting every feature into a trusted platform for all 20+ clubs.
                  </p>
                </div>
              </div>

              {/* ----------------- PHASE 3: THE MOBILE APP ----------------- */}
              <div className="flex flex-col">
                {/* Node 03 */}
                <div className="flex flex-col items-center text-center mb-4 md:mb-5">
                  <div className="w-12 h-12 rounded-full bg-slate-900 dark:bg-white text-white dark:text-slate-900 flex items-center justify-center font-bold text-sm sm:text-base shadow-sm border-4 border-slate-50 dark:border-slate-950 mb-2">
                    03
                  </div>
                  <span className="text-xs font-semibold tracking-wide text-slate-600 dark:text-slate-400">
                    Phase 3 <span className="text-slate-300 dark:text-slate-600 mx-1">•</span> The Mobile Chapter
                  </span>
                </div>

                {/* Content */}
                <div className="pt-2">
                  <div className="flex items-center gap-2 mb-2.5">
                    <Smartphone className="w-5 h-5 text-slate-900 dark:text-white shrink-0" />
                    <h3 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
                      The Mobile App
                    </h3>
                  </div>

                  <div className="w-full h-px bg-slate-200/80 dark:bg-slate-800 mb-3.5" />

                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed font-normal">
                    Expanded into a full mobile app for everyday campus use, bringing push notifications, event alerts, and digital entry passes straight to students' pockets.
                  </p>
                </div>
              </div>

            </div>
          </div>
        </section>

        {/* ========================================================================= */}
        {/* 3. THE CREATORS: 3-COLUMN CARD GRID (CLEAN, MODERN & BALANCED)             */}
        {/* ========================================================================= */}
        <section className="space-y-6 pt-6 border-t border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
              The Creators
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              Built by three students from batch 2028 of WCE Sangli.
            </p>
          </div>

          {/* 3-Column Balanced Card Grid */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 sm:gap-7">
            {team.map((member) => (
              <div 
                key={member.name}
                className="group flex flex-col justify-between rounded-3xl bg-white dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 p-5 shadow-xs hover:shadow-md hover:border-blue-400/50 dark:hover:border-blue-500/50 transition-all duration-300"
              >
                <div>
                  {/* Portrait Photo (Enlarged) */}
                  <div className="w-full aspect-[3/3.6] sm:h-80 md:h-84 rounded-2xl overflow-hidden shadow-xs border border-slate-200/70 dark:border-slate-800 bg-slate-100 dark:bg-slate-800 mb-4">
                    <img 
                      src={member.image} 
                      alt={member.name}
                      className={`w-full h-full object-cover transition-transform duration-500 group-hover:scale-105 ${member.imageClasses}`}
                    />
                  </div>

                  {/* Member Meta without Role Badge */}
                  <div className="space-y-1">
                    <h3 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white tracking-tight">
                      {member.name}
                    </h3>

                    <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                      {member.degree}
                    </p>
                  </div>
                </div>

                {/* Bottom Action Pill Buttons */}
                <div className="pt-4 mt-4 border-t border-slate-100 dark:border-slate-800/80 flex items-center gap-2">
                  <a
                    href={`mailto:${member.email}`}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>Email</span>
                  </a>
                  <a
                    href={member.linkedin}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50/80 dark:bg-blue-950/50 hover:bg-blue-100/80 dark:hover:bg-blue-900/60 transition-colors"
                  >
                    <Linkedin className="w-3.5 h-3.5" />
                    <span>LinkedIn</span>
                  </a>
                  {member.github && (
                    <a
                      href={member.github}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-2 rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      aria-label="GitHub Profile"
                    >
                      <Github className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
