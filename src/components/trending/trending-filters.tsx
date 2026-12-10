"use client";

export type TimeWindow = 'day' | 'week' | 'month';

interface TrendingFiltersProps {
  timeWindow: TimeWindow;
  language: string | null;
  languages: string[];
  onTimeWindowChange: (tw: TimeWindow) => void;
  onLanguageChange: (lang: string | null) => void;
}

const TIME_WINDOWS: { value: TimeWindow; label: string }[] = [
  { value: 'day', label: 'Today' },
  { value: 'week', label: 'This Week' },
  { value: 'month', label: 'This Month' },
];

export function TrendingFilters({ timeWindow, language, languages, onTimeWindowChange, onLanguageChange }: TrendingFiltersProps) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      {/* Time Window Segmented Control */}
      <div className="flex rounded-lg overflow-hidden border border-gray-700/50">
        {TIME_WINDOWS.map(tw => (
          <button
            key={tw.value}
            onClick={() => onTimeWindowChange(tw.value)}
            className={`px-4 py-2 text-sm font-medium transition-colors ${
              timeWindow === tw.value
                ? 'bg-chart-1/20 text-chart-1 border-chart-1/40'
                : 'bg-accent text-muted-foreground hover:text-foreground'
            }`}
          >
            {tw.label}
          </button>
        ))}
      </div>

      {/* Language Filter Dropdown */}
      <select
        value={language || ''}
        onChange={(e) => onLanguageChange(e.target.value || null)}
        className="bg-accent text-foreground border border-gray-700/50 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-chart-1/50"
      >
        <option value="">All Languages</option>
        {languages.map(lang => (
          <option key={lang} value={lang}>{lang}</option>
        ))}
      </select>
    </div>
  );
}
