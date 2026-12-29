import React from 'react';
import { Page } from '../types/page';
import { ExternalLink, ChevronRight } from 'lucide-react';

interface FooterProps {
  currentPage?: Page;
  onNavigate: (page: Page) => void;
}

export default function Footer({ currentPage, onNavigate }: FooterProps) {
  return (
    <footer className="mt-20 border-t border-slate-200 dark:border-slate-800 bg-white/70 dark:bg-slate-900/50 backdrop-blur-lg">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8 lg:gap-12">

          {/* Brand & Mission */}
          <div className="md:col-span-2 space-y-4">
            <div className="flex items-center gap-3 cursor-pointer" onClick={() => onNavigate('home')}>
              <img
                src="/wce-logo.png"
                alt="WCE Logo"
                className="w-8 h-8 object-contain"
                onError={(e) => {
                  (e.target as HTMLElement).style.display = 'none';
                }}
              />
              <span className="text-lg font-serif font-bold text-slate-900 dark:text-white">
                ClubConnect <span className="text-xs font-sans font-medium text-blue-600 dark:text-blue-400">WCE Sangli</span>
              </span>
            </div>

            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 max-w-md leading-relaxed">
              The unified campus hub for 20+ clubs, student chapters, and societies at Walchand College of Engineering, Sangli. Built by students to keep campus life vibrant and organized.
            </p>

            {/* Google Play Store Badge */}
            <div className="pt-1">
              <a
                href="https://play.google.com/store/apps/details?id=in.ac.wce.clubconnect"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-black dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 shadow-xs hover:shadow-md transition-all hover:scale-[1.02] border border-slate-700/50 dark:border-slate-300/50 group"
              >
                <svg className="w-5 h-5 fill-current text-[#00E676] dark:text-[#00C853] shrink-0" viewBox="0 0 24 24">
                  <path d="M3.609 1.814L13.792 12 3.61 22.186a2.003 2.003 0 0 1-.61-.926V2.74c.14-.363.36-.684.609-.926zm11.233 11.233l2.25 2.25-11.838 6.83 9.588-9.08zm2.25-2.25l-2.25 2.25-9.588-9.08 11.838 6.83zm1.184 1.184l3.197 1.844a1.365 1.365 0 0 1 0 2.35l-3.197 1.844-2.025-2.025 2.025-2.013z"/>
                </svg>
                <div className="text-left">
                  <p className="text-[9px] uppercase tracking-wider text-slate-400 dark:text-slate-500 leading-none">Get it on</p>
                  <p className="font-bold text-xs leading-tight">Google Play</p>
                </div>
                <ExternalLink className="w-3.5 h-3.5 opacity-60 ml-1 group-hover:translate-x-0.5 transition-transform" />
              </a>
            </div>
          </div>

          {/* Quick Links */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-white">
              Platform
            </h4>
            <ul className="space-y-2 text-xs sm:text-sm">
              <li>
                <button
                  onClick={() => onNavigate('dashboard')}
                  className="text-slate-600 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
                >
                  Clubs Directory
                </button>
              </li>
              <li>
                <button
                  onClick={() => onNavigate('events')}
                  className="text-slate-600 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
                >
                  Campus Events
                </button>
              </li>
              <li>
                <button
                  onClick={() => onNavigate('calendar')}
                  className="text-slate-600 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
                >
                  Monthly Calendar
                </button>
              </li>
              <li>
                <button
                  onClick={() => onNavigate('announcements')}
                  className="text-slate-600 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
                >
                  Announcements
                </button>
              </li>
              <li>
                <a
                  href="https://play.google.com/store/apps/details?id=in.ac.wce.clubconnect"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-slate-600 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors flex items-center gap-1.5"
                >
                  <span>Android App</span>
                  <ExternalLink className="w-3 h-3 text-slate-400" />
                </a>
              </li>
            </ul>
          </div>

          {/* Institutional Links & Resources */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-white">
              Institution & ERP
            </h4>
            <ul className="space-y-2 text-xs sm:text-sm">
              <li>
                <a
                  href="http://www.walchandsangli.ac.in/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-slate-600 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors flex items-center gap-1.5"
                >
                  <span>WCE Official Website</span>
                  <ExternalLink className="w-3 h-3 text-slate-400" />
                </a>
              </li>
              <li>
                <a
                  href="https://wic.walchandsangli.ac.in/login.aspx"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-slate-600 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors flex items-center gap-1.5"
                >
                  <span>WIC / ERP Portal</span>
                  <ExternalLink className="w-3 h-3 text-slate-400" />
                </a>
              </li>
            </ul>
          </div>

        </div>

        {/* Bottom Credits Bar */}
        <div className="mt-10 pt-6 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <p>© {new Date().getFullYear()} Walchand College of Engineering, Sangli. All rights reserved.</p>

          {/* About Us Pill Button (hidden when already on About Us page) */}
          {currentPage !== 'about' && (
            <button
              onClick={() => onNavigate('about')}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-[#002147] hover:bg-[#001833] dark:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs sm:text-sm font-semibold shadow-xs hover:shadow transition-all hover:scale-[1.02] active:scale-[0.98] group"
            >
              <span>About Us</span>
              <ChevronRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
            </button>
          )}
        </div>
      </div>
    </footer>
  );
}
