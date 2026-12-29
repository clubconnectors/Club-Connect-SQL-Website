import React, { useState, useEffect, useRef } from 'react';
import { Search, User, X, ChevronDown, Check, UserPlus } from 'lucide-react';
import { ClubMember } from '../types/auth';

interface MemberSelectProps {
  members: ClubMember[];
  value: string; // The selected email
  onChange: (email: string) => void;
  placeholder?: string;
  label?: string;
  required?: boolean;
  disabled?: boolean;
  className?: string;
  allowCustomEmail?: boolean;
}

export default function MemberSelect({
  members,
  value,
  onChange,
  placeholder = 'Select or search a member...',
  label,
  required = false,
  disabled = false,
  className = '',
  allowCustomEmail = true
}: MemberSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Find currently selected member by email
  const selectedMember = members.find(
    m => m.email.toLowerCase() === (value || '').toLowerCase()
  );

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Filter members based on search query
  const filteredMembers = members.filter(m => {
    const query = searchQuery.toLowerCase().trim();
    if (!query) return true;
    return (
      (m.name || '').toLowerCase().includes(query) ||
      (m.email || '').toLowerCase().includes(query) ||
      (m.role || '').toLowerCase().includes(query)
    );
  });

  const handleSelectMember = (member: ClubMember) => {
    onChange(member.email);
    setSearchQuery('');
    setIsOpen(false);
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    onChange('');
    setSearchQuery('');
  };

  const handleCustomEmailSelect = () => {
    if (searchQuery.trim()) {
      onChange(searchQuery.trim());
      setSearchQuery('');
      setIsOpen(false);
    }
  };

  return (
    <div className={`relative ${className}`} ref={containerRef}>
      {label && (
        <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5 flex items-center justify-between">
          <span>
            {label} {required && <span className="text-red-500">*</span>}
          </span>
          {value && (
            <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
              {selectedMember ? `${selectedMember.name} selected` : 'Custom email'}
            </span>
          )}
        </label>
      )}

      {/* Selected Box / Input Trigger */}
      <div
        onClick={() => {
          if (!disabled) {
            setIsOpen(!isOpen);
            if (!isOpen) {
              setTimeout(() => inputRef.current?.focus(), 50);
            }
          }
        }}
        className={`w-full min-h-[42px] px-3 py-2 bg-slate-50 dark:bg-slate-700/60 border rounded-lg flex items-center justify-between gap-2 cursor-pointer transition-all ${
          isOpen
            ? 'border-blue-500 ring-2 ring-blue-500/20'
            : 'border-slate-300 dark:border-slate-600 hover:border-slate-400 dark:hover:border-slate-500'
        } ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
      >
        <div className="flex items-center gap-2 flex-1 min-w-0 overflow-hidden">
          <User className="w-4 h-4 text-slate-400 flex-shrink-0" />
          {value ? (
            <div className="flex items-center gap-2 flex-1 min-w-0">
              {selectedMember ? (
                <>
                  <span className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                    {selectedMember.name}
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400 truncate hidden sm:inline">
                    ({selectedMember.email})
                  </span>
                  {selectedMember.role && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 font-medium whitespace-nowrap ml-auto">
                      {selectedMember.role}
                    </span>
                  )}
                </>
              ) : (
                <span className="text-sm font-medium text-slate-900 dark:text-white truncate">
                  {value}
                </span>
              )}
            </div>
          ) : (
            <span className="text-sm text-slate-400 dark:text-slate-500 select-none">
              {placeholder}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 flex-shrink-0">
          {value && !disabled && (
            <button
              type="button"
              onClick={handleClear}
              className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded transition-colors"
              title="Clear selection"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <ChevronDown
            className={`w-4 h-4 text-slate-400 transition-transform duration-200 ${
              isOpen ? 'transform rotate-180 text-blue-500' : ''
            }`}
          />
        </div>
      </div>

      {/* Dropdown Menu */}
      {isOpen && !disabled && (
        <div className="absolute z-50 left-0 right-0 mt-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl overflow-hidden animate-in fade-in duration-150">
          {/* Search Box */}
          <div className="p-2 border-b border-slate-100 dark:border-slate-700/60 bg-slate-50/70 dark:bg-slate-800/80">
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                ref={inputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onClick={(e) => e.stopPropagation()}
                placeholder="Search by name, email, or role..."
                className="w-full pl-9 pr-3 py-1.5 text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          {/* Member Options List */}
          <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-700/40">
            {filteredMembers.length > 0 ? (
              filteredMembers.map((member) => {
                const isSelected = member.email.toLowerCase() === (value || '').toLowerCase();
                return (
                  <div
                    key={member.id || member.email}
                    onClick={() => handleSelectMember(member)}
                    className={`px-3 py-2.5 flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-blue-50 dark:bg-blue-900/30'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-700/50'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                          {member.name}
                        </span>
                        {member.role && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 font-medium">
                            {member.role}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {member.email}
                      </p>
                    </div>
                    {isSelected && (
                      <Check className="w-4 h-4 text-blue-600 dark:text-blue-400 flex-shrink-0" />
                    )}
                  </div>
                );
              })
            ) : (
              <div className="p-4 text-center text-sm text-slate-500 dark:text-slate-400">
                No matching members found
              </div>
            )}

            {/* Option to use custom entered email if search query is provided */}
            {allowCustomEmail && searchQuery.trim() && !members.some(m => m.email.toLowerCase() === searchQuery.trim().toLowerCase()) && (
              <div
                onClick={handleCustomEmailSelect}
                className="px-3 py-2.5 bg-slate-50/80 dark:bg-slate-900/50 hover:bg-blue-50 dark:hover:bg-blue-900/30 cursor-pointer flex items-center gap-2 text-blue-600 dark:text-blue-400 text-sm font-medium transition-colors"
              >
                <UserPlus className="w-4 h-4 flex-shrink-0" />
                <span className="truncate">Use custom email: "{searchQuery.trim()}"</span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
