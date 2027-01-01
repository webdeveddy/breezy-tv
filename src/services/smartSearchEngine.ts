import type { LiveChannel } from '../data/catalog';
import { MAIN_CATEGORIES, type MainCategory } from './categoryNormalizer';

export type MatchReasonBadge =
  | 'Exact Match'
  | 'On Now'
  | 'Up Next'
  | 'Channel Match'
  | 'Closest Match'
  | 'Topic Match'
  | 'Similar Show'
  | 'Same Category'
  | 'Recommended';

export interface ScoredSearchChannel {
  channel: LiveChannel;
  score: number;
  badge: MatchReasonBadge;
  matchedProgramTitle?: string;
}

export interface SmartSearchOutcome {
  normalizedQuery: string;
  matchMode: 'browse' | 'direct' | 'closest';
  matches: ScoredSearchChannel[];
  recommendations: ScoredSearchChannel[];
  recommendationHeading: string;
  inferredCategories: MainCategory[];
}

export type AutocompleteSuggestionType = 'channel' | 'show' | 'genre' | 'number';

export interface AutocompleteSuggestion {
  id: string;
  label: string;
  type: AutocompleteSuggestionType;
  subLabel?: string;
  channel?: LiveChannel;
}

const STOP_WORDS = new Set([
  'the',
  'a',
  'an',
  'and',
  'or',
  'for',
  'of',
  'to',
  'in',
  'on',
  'at',
  'with',
  'by',
  'me',
  'my',
  'please',
  'alexa',
  'breezy',
  'tv',
  'live',
  'channel',
  'channels',
  'show',
  'shows',
  'watch',
  'play',
  'find',
  'search',
  'stream',
  'streaming',
  'something',
  'like',
  'similar',
]);

interface TopicExpansion {
  triggers: string[];
  synonyms: string[];
  categories: MainCategory[];
}

const TOPIC_EXPANSIONS: TopicExpansion[] = [
  {
    triggers: ['football', 'nfl', 'ncaa', 'touchdown', 'quarterback', 'superbowl'],
    synonyms: ['football', 'nfl', 'sports', 'soccer', 'gridiron', 'game'],
    categories: ['Sports'],
  },
  {
    triggers: ['soccer', 'premier', 'fifa', 'champions', 'mls', 'laliga', 'goal'],
    synonyms: ['soccer', 'football', 'fifa', 'sports', 'match', 'club'],
    categories: ['Sports'],
  },
  {
    triggers: ['basketball', 'nba', 'wnba', 'hoops', 'dunk'],
    synonyms: ['basketball', 'nba', 'sports', 'court'],
    categories: ['Sports'],
  },
  {
    triggers: ['baseball', 'mlb', 'softball'],
    synonyms: ['baseball', 'mlb', 'sports'],
    categories: ['Sports'],
  },
  {
    triggers: ['hockey', 'nhl', 'puck'],
    synonyms: ['hockey', 'nhl', 'sports', 'ice'],
    categories: ['Sports'],
  },
  {
    triggers: ['racing', 'f1', 'formula', 'nascar', 'motorsport', 'indycar', 'cars', 'auto'],
    synonyms: ['racing', 'motorsport', 'nascar', 'formula', 'auto', 'cars', 'speed', 'sports'],
    categories: ['Sports', 'Entertainment & Lifestyle'],
  },
  {
    triggers: ['boxing', 'ufc', 'mma', 'wrestling', 'wwe', 'fight', 'combat', 'tna'],
    synonyms: ['boxing', 'mma', 'ufc', 'wrestling', 'fight', 'combat', 'sports'],
    categories: ['Sports'],
  },
  {
    triggers: ['golf', 'pga', 'tennis', 'sport', 'sports', 'espn', 'tsn', 'fox sports'],
    synonyms: ['sports', 'golf', 'tennis', 'espn', 'live sports', 'athletics'],
    categories: ['Sports'],
  },
  {
    triggers: ['horror', 'scary', 'thriller', 'terror', 'zombie', 'ghost', 'slasher', 'monster'],
    synonyms: ['horror', 'thriller', 'terror', 'scary', 'chiller', 'dark', 'mystery', 'movies'],
    categories: ['Movies', 'TV Series & 24/7'],
  },
  {
    triggers: ['comedy', 'funny', 'sitcom', 'standup', 'laugh', 'humor', 'jokes'],
    synonyms: ['comedy', 'sitcom', 'funny', 'standup', 'laugh', 'entertainment', 'movies'],
    categories: ['Comedy', 'Movies', 'TV Series & 24/7', 'Entertainment & Lifestyle'],
  },
  {
    triggers: ['action', 'adventure', 'superhero', 'spy', 'martial', 'blockbuster', 'thriller'],
    synonyms: ['action', 'adventure', 'thriller', 'cinema', 'movies', 'hero'],
    categories: ['Movies', 'TV Series & 24/7'],
  },
  {
    triggers: ['scifi', 'sci-fi', 'science fiction', 'space', 'alien', 'trek', 'fantasy', 'cyber'],
    synonyms: ['sci-fi', 'scifi', 'space', 'fantasy', 'trek', 'future', 'movies', 'series'],
    categories: ['Movies', 'TV Series & 24/7', 'Documentary & Science'],
  },
  {
    triggers: ['western', 'westerns', 'cowboy', 'classic', 'retro', 'noir', 'oldies'],
    synonyms: ['western', 'classic', 'retro', 'vintage', 'cinema', 'movies'],
    categories: ['Movies', 'TV Series & 24/7'],
  },
  {
    triggers: ['romance', 'romantic', 'love', 'drama', 'hallmark', 'lifetime', 'soap'],
    synonyms: ['romance', 'drama', 'love', 'hallmark', 'movies', 'series'],
    categories: ['Movies', 'TV Series & 24/7', 'Entertainment & Lifestyle'],
  },
  {
    triggers: ['crime', 'detective', 'mystery', 'forensic', 'murder', 'court', 'police', 'cop', 'law', 'judge'],
    synonyms: ['crime', 'true crime', 'mystery', 'forensic', 'court', 'judge', 'detective', 'investigation'],
    categories: ['Crime & Mystery', 'TV Series & 24/7', 'Documentary & Science', 'Movies'],
  },
  {
    triggers: ['reality', 'game show', 'gameshow', 'jeopardy', 'feud', 'survivor', 'auction', 'pawn', 'talent'],
    synonyms: ['reality', 'game show', 'competition', 'trivia', 'feud', 'survivor', 'auction'],
    categories: ['Reality & Game Shows', 'TV Series & 24/7', 'Entertainment & Lifestyle'],
  },
  {
    triggers: ['movie', 'movies', 'film', 'films', 'cinema', 'flicks'],
    synonyms: ['movies', 'cinema', 'film', 'action', 'comedy', 'drama', 'thriller'],
    categories: ['Movies'],
  },
  {
    triggers: ['series', 'sitcoms', 'episodes', 'binge', 'marathon', '24/7', '247'],
    synonyms: ['series', '24/7', 'sitcom', 'drama', 'comedy', 'episodes'],
    categories: ['TV Series & 24/7', 'Comedy'],
  },
  {
    triggers: ['anime', 'manga', 'crunchyroll', 'naruto', 'pokemon', 'dragon ball', 'shonen'],
    synonyms: ['anime', 'manga', 'crunchyroll', 'animation', 'cartoon', 'shonen'],
    categories: ['Anime', 'Kids & Animation'],
  },
  {
    triggers: ['kids', 'cartoon', 'cartoons', 'animation', 'toons', 'family', 'nick', 'disney', 'pbs'],
    synonyms: ['kids', 'cartoon', 'animation', 'family', 'nick', 'toons', 'children'],
    categories: ['Kids & Animation', 'Anime'],
  },
  {
    triggers: ['gaming', 'esports', 'gamer', 'twitch', 'ign', 'minecraft', 'arcade', 'tech', 'gadgets'],
    synonyms: ['gaming', 'esports', 'gamer', 'arcade', 'tech', 'gadgets', 'streaming'],
    categories: ['Gaming & Tech', 'Entertainment & Lifestyle'],
  },
  {
    triggers: ['news', 'breaking', 'headlines', 'politics', 'world', 'weather', 'cnn', 'bbc', 'abc', 'nbc', 'cbs', 'cbc', 'fox', 'msnbc'],
    synonyms: ['news', 'breaking', 'world', 'weather', 'headlines', 'live news', 'business'],
    categories: ['News & Business'],
  },
  {
    triggers: ['business', 'finance', 'stocks', 'market', 'money', 'economy', 'crypto', 'bloomberg', 'cnbc'],
    synonyms: ['business', 'finance', 'bloomberg', 'cnbc', 'market', 'news'],
    categories: ['News & Business'],
  },
  {
    triggers: ['cooking', 'food', 'kitchen', 'chef', 'baking', 'recipe', 'culinary', 'home', 'garden', 'diy', 'travel', 'lifestyle', 'fashion', 'fitness'],
    synonyms: ['food', 'cooking', 'kitchen', 'chef', 'home', 'travel', 'lifestyle', 'fashion', 'fitness'],
    categories: ['Entertainment & Lifestyle', 'Documentary & Science'],
  },
  {
    triggers: ['documentary', 'documentaries', 'doc', 'nature', 'wildlife', 'animals', 'science', 'history', 'discovery', 'earth', 'planet', 'biography', 'natgeo'],
    synonyms: ['documentary', 'nature', 'science', 'history', 'wildlife', 'discovery', 'earth', 'space'],
    categories: ['Documentary & Science'],
  },
  {
    triggers: ['music', 'radio', 'concert', 'mtv', 'vevo', 'hits', 'rock', 'pop', 'jazz', 'country', 'hiphop', 'hip hop', 'rap', 'classical', 'songs'],
    synonyms: ['music', 'vevo', 'mtv', 'radio', 'concert', 'hits', 'rock', 'pop', 'country', 'jazz'],
    categories: ['Music & Radio'],
  },
  {
    triggers: ['faith', 'gospel', 'church', 'inspirational', 'meditation', 'relax', 'wellness', 'calm'],
    synonyms: ['faith', 'inspirational', 'wellness', 'meditation', 'relax', 'calm'],
    categories: ['Faith & Wellness', 'Entertainment & Lifestyle'],
  },
  {
    triggers: ['spanish', 'espanol', 'español', 'latino', 'noticias', 'deportes', 'telemundo', 'univision', 'arabic', 'french', 'francais', 'international', 'canada', 'uk', 'british', 'bollywood', 'hindi', 'korean'],
    synonyms: ['spanish', 'latino', 'noticias', 'arabic', 'french', 'international', 'world', 'bollywood'],
    categories: ['International', 'News & Business'],
  },
];

const CURATED_GENRE_TERMS = [
  ...MAIN_CATEGORIES,
  'Action',
  'Thriller & Suspense',
  'Drama',
  'Horror',
  'Sci-Fi & Fantasy',
  'Romance',
  'True Crime',
  'Western & Classics',
  'Food & Cooking',
  'Home & Lifestyle',
  'Stand-Up Comedy',
  'Game Shows',
  '24/7 Channels',
  'Football & Soccer',
  'Basketball',
  'Racing & F1',
  'Wrestling & MMA',
];

function normalizeText(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenize(raw: string): string[] {
  const norm = normalizeText(raw);
  if (!norm) return [];
  const all = norm.split(' ').filter((w) => w.length > 0);
  const meaningful = all.filter((w) => !STOP_WORDS.has(w));
  return meaningful.length > 0 ? meaningful : all;
}

function channelQualityBoost(ch: LiveChannel): number {
  let boost = 0;
  if (ch.hasEpg) boost += 6;
  if (ch.logo) boost += 4;
  if (ch.streamSources.length > 1) boost += 2;
  return boost;
}

interface IndexedUpcoming {
  raw: string;
  norm: string;
  words: string[];
  desc: string;
}

interface IndexedChannelEntry {
  channel: LiveChannel;
  qualityBoost: number;
  nameNorm: string;
  nameWords: string[];
  namePrefix: string;
  showNorm: string;
  showWords: string[];
  descNorm: string;
  catNorm: string;
  providerNorm: string;
  numNorm: string;
  metaLower: string;
  metaWords: string[];
  fullHaystack: string;
  upcomingTitles: IndexedUpcoming[];
}

interface AutocompleteCandidate {
  id: string;
  label: string;
  normLabel: string;
  words: string[];
  type: AutocompleteSuggestionType;
  subLabel?: string;
  channel?: LiveChannel;
  baseWeight: number;
}

interface SearchCatalogIndex {
  entries: IndexedChannelEntry[];
  autocompletePool: AutocompleteCandidate[];
}

// WeakMap cache guarantees O(1) index reuse across keystrokes & automatic GC when channel list refreshes
const catalogIndexCache = new WeakMap<LiveChannel[], SearchCatalogIndex>();

function getCatalogIndex(channels: LiveChannel[]): SearchCatalogIndex {
  const cached = catalogIndexCache.get(channels);
  if (cached) return cached;

  const entries: IndexedChannelEntry[] = new Array(channels.length);
  const autocompletePool: AutocompleteCandidate[] = [];
  const seenKey = new Set<string>();

  // 1. Add curated popular genres & main categories to autocomplete
  for (const term of CURATED_GENRE_TERMS) {
    const normLabel = normalizeText(term);
    if (!normLabel || seenKey.has(`g:${normLabel}`)) continue;
    seenKey.add(`g:${normLabel}`);
    autocompletePool.push({
      id: `genre-${normLabel}`,
      label: term,
      normLabel,
      words: normLabel.split(' ').filter(Boolean),
      type: 'genre',
      subLabel: 'Genre',
      baseWeight: 26,
    });
  }

  for (let i = 0; i < channels.length; i += 1) {
    const ch = channels[i];
    const nameNorm = normalizeText(ch.name);
    const showNorm = normalizeText(ch.currentShow);
    const descNorm = normalizeText(ch.description);
    const catNorm = normalizeText(`${ch.mainCategory} ${ch.subCategory} ${ch.category}`);
    const providerNorm = normalizeText(`${ch.sourceName ?? ''} ${ch.groupTitle ?? ''}`);
    const numNorm = ch.number.toLowerCase();
    const nameWords = nameNorm ? nameNorm.split(' ') : [];
    const showWords = showNorm ? showNorm.split(' ') : [];
    const upcomingTitles: IndexedUpcoming[] = [];
    for (let j = 0; j < ch.programs.length; j += 1) {
      const p = ch.programs[j];
      if (!p.isLive) {
        const upNorm = normalizeText(p.title);
        upcomingTitles.push({
          raw: p.title,
          norm: upNorm,
          words: upNorm ? upNorm.split(' ') : [],
          desc: normalizeText(p.description),
        });
      }
    }
    const metaCombined = `${catNorm} ${providerNorm} ${descNorm}`.trim();
    const metaWords = metaCombined ? metaCombined.split(' ') : [];
    const qualityBoost = channelQualityBoost(ch);

    entries[i] = {
      channel: ch,
      qualityBoost,
      nameNorm,
      nameWords,
      namePrefix: nameWords.slice(0, 2).join(' '),
      showNorm,
      showWords,
      descNorm,
      catNorm,
      providerNorm,
      numNorm,
      metaLower: `${ch.mainCategory} ${ch.subCategory} ${ch.category} ${ch.name} ${ch.groupTitle ?? ''} ${ch.currentShow}`.toLowerCase(),
      metaWords,
      fullHaystack: `${nameNorm} ${showNorm} ${catNorm} ${descNorm}`,
      upcomingTitles,
    };

    // Add channel name to autocomplete pool (deduplicated by normalized name)
    if (nameNorm && !seenKey.has(`c:${nameNorm}`)) {
      seenKey.add(`c:${nameNorm}`);
      autocompletePool.push({
        id: `ch-${ch.id}`,
        label: ch.name,
        normLabel: nameNorm,
        words: nameWords,
        type: 'channel',
        subLabel: `CH ${ch.number} · ${ch.mainCategory}`,
        channel: ch,
        baseWeight: 20 + qualityBoost,
      });
    }

    // Add distinct live EPG show titles to autocomplete pool
    if (
      ch.hasEpg &&
      showNorm &&
      showNorm.length >= 3 &&
      showNorm !== nameNorm &&
      showNorm !== 'live broadcast' &&
      !seenKey.has(`s:${showNorm}`)
    ) {
      seenKey.add(`s:${showNorm}`);
      autocompletePool.push({
        id: `show-${ch.id}`,
        label: ch.currentShow,
        normLabel: showNorm,
        words: showWords,
        type: 'show',
        subLabel: `On ${ch.name}`,
        channel: ch,
        baseWeight: 18 + qualityBoost * 0.5,
      });
    }

    // Add sub-category labels discovered in the catalog
    const subNorm = normalizeText(ch.subCategory);
    if (subNorm && subNorm !== 'general' && !seenKey.has(`g:${subNorm}`)) {
      seenKey.add(`g:${subNorm}`);
      autocompletePool.push({
        id: `sub-${subNorm}`,
        label: ch.subCategory,
        normLabel: subNorm,
        words: subNorm.split(' ').filter(Boolean),
        type: 'genre',
        subLabel: ch.mainCategory,
        baseWeight: 22,
      });
    }
  }

  const index: SearchCatalogIndex = { entries, autocompletePool };
  catalogIndexCache.set(channels, index);
  return index;
}

/**
 * Ultra-fast (<1ms) typeahead autocomplete suggestions for Search & In-Player TV Guide.
 * Ranks prefix matches first, then word-prefix matches, then substring matches,
 * plus exact/prefix channel number lookup when typing digits.
 */
export function getAutocompleteSuggestions(
  channels: LiveChannel[],
  rawQuery: string,
  maxSuggestions = 7
): AutocompleteSuggestion[] {
  const trimmed = rawQuery.trim();
  if (!trimmed) return [];
  const normQuery = normalizeText(trimmed);
  if (!normQuery) return [];

  const { entries, autocompletePool } = getCatalogIndex(channels);
  const isNumericQuery = /^\d+$/.test(normQuery);

  const scored: { suggestion: AutocompleteSuggestion; score: number }[] = [];
  const seenLabels = new Set<string>();

  // If user is typing numbers (e.g. "10", "24"), prioritize matching channel numbers immediately
  if (isNumericQuery) {
    for (let i = 0; i < entries.length; i += 1) {
      const e = entries[i];
      if (e.numNorm === normQuery || e.numNorm.startsWith(normQuery)) {
        const key = `num:${e.channel.id}`;
        if (seenLabels.has(key)) continue;
        seenLabels.add(key);
        scored.push({
          score: (e.numNorm === normQuery ? 240 : 170) + e.qualityBoost,
          suggestion: {
            id: `num-${e.channel.id}`,
            label: e.channel.name,
            type: 'number',
            subLabel: `CH ${e.channel.number} · ${e.channel.currentShow}`,
            channel: e.channel,
          },
        });
      }
    }
  }

  for (let i = 0; i < autocompletePool.length; i += 1) {
    const item = autocompletePool[i];
    if (item.normLabel === normQuery && item.type !== 'channel') {
      // Skip redundant identical genre text when user already typed it completely
      continue;
    }

    let matchScore = 0;
    if (item.normLabel.startsWith(normQuery)) {
      matchScore = 160 - Math.min(35, item.normLabel.length - normQuery.length);
    } else {
      let wordPrefixHit = false;
      for (let w = 0; w < item.words.length; w += 1) {
        if (item.words[w].startsWith(normQuery)) {
          wordPrefixHit = true;
          break;
        }
      }
      if (wordPrefixHit) {
        matchScore = 120;
      } else if (normQuery.length >= 2 && item.normLabel.includes(normQuery)) {
        matchScore = 80;
      }
    }

    if (matchScore > 0) {
      const dedupeKey = item.normLabel;
      if (seenLabels.has(dedupeKey)) continue;
      seenLabels.add(dedupeKey);
      scored.push({
        score: matchScore + item.baseWeight,
        suggestion: {
          id: item.id,
          label: item.label,
          type: item.type,
          subLabel: item.subLabel,
          channel: item.channel,
        },
      });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.suggestion.label.localeCompare(b.suggestion.label));
  return scored.slice(0, maxSuggestions).map((s) => s.suggestion);
}

/**
 * Fast bounded Levenshtein edit distance (max distance 2) for catching Alexa / voice recognition typos.
 */
function boundedEditDistance(a: string, b: string, maxDist = 2): number {
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > maxDist) return maxDist + 1;
  if (a === b) return 0;

  let prev = new Array<number>(lb + 1);
  let curr = new Array<number>(lb + 1);
  for (let j = 0; j <= lb; j += 1) prev[j] = j;

  for (let i = 1; i <= la; i += 1) {
    curr[0] = i;
    let rowMin = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= lb; j += 1) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      const val = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      curr[j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[lb];
}

function tokenFuzzyMatchScore(queryToken: string, targetWords: string[]): number {
  if (queryToken.length < 2) return 0;
  let best = 0;
  for (let i = 0; i < targetWords.length; i += 1) {
    const w = targetWords[i];
    if (w === queryToken) return 1.0;
    if (w.startsWith(queryToken) && queryToken.length >= 3) {
      if (best < 0.85) best = 0.85;
      continue;
    }
    if (queryToken.startsWith(w) && w.length >= 4) {
      if (best < 0.72) best = 0.72;
      continue;
    }
    if (w.includes(queryToken) && queryToken.length >= 4) {
      if (best < 0.7) best = 0.7;
      continue;
    }
    if (queryToken.length >= 4 && w.length >= 4) {
      const allowed = queryToken.length >= 6 ? 2 : 1;
      const dist = boundedEditDistance(queryToken, w, allowed);
      if (dist <= allowed) {
        const s = dist === 1 ? 0.65 : 0.45;
        if (best < s) best = s;
      }
    }
  }
  return best;
}

function expandQuerySemantics(normQuery: string, tokens: string[]): {
  synonyms: Set<string>;
  categories: MainCategory[];
} {
  const synonyms = new Set<string>();
  const categories = new Set<MainCategory>();

  for (const exp of TOPIC_EXPANSIONS) {
    const matched = exp.triggers.some(
      (trigger) =>
        normQuery.includes(trigger) ||
        tokens.some(
          (tok) =>
            tok === trigger ||
            (tok.length >= 4 && trigger.length >= 4 && boundedEditDistance(tok, trigger, 1) <= 1)
        )
    );
    if (matched) {
      for (const s of exp.synonyms) synonyms.add(s);
      for (const c of exp.categories) categories.add(c);
    }
  }

  return { synonyms, categories: Array.from(categories) };
}

function entryMatchesFilter(entry: IndexedChannelEntry, activeFilter: string): boolean {
  if (activeFilter === 'All') return true;
  const ch = entry.channel;
  const f = activeFilter.toLowerCase();
  const meta = entry.metaLower;

  if (f === 'live tv') return ch.mainCategory === 'Live TV';
  if (f === 'movies') return ch.mainCategory === 'Movies' || ch.category === 'Movies';
  if (f === 'tv series') return ch.mainCategory === 'TV Series & 24/7' || /\b(24\/7|series|sitcom)\b/.test(meta);
  if (f === 'sports') return ch.mainCategory === 'Sports' || ch.category === 'Sports';
  if (f === 'news') return ch.mainCategory === 'News & Business' || ch.category === 'News';
  if (f === 'action') return /\b(action|thriller|suspense|martial|spy|war|adventure)\b/.test(meta);
  if (f === 'comedy') return ch.mainCategory === 'Comedy' || /\b(comedy|sitcom|stand-?up|funny|laugh|humor|rom-?com)\b/.test(meta);
  if (f === 'drama') return /\b(drama|romance|prestige|soap|hallmark|lifetime|heartland)\b/.test(meta);
  if (f === 'horror') return /\b(horror|terror|scary|chiller|ghost|zombie|slasher|paranormal|monster)\b/.test(meta);
  if (f === 'sci-fi') return /\b(sci-?fi|fantasy|space|alien|star trek|doctor who|stargate|cyber)\b/.test(meta);
  if (f === 'crime & mystery') return ch.mainCategory === 'Crime & Mystery' || /\b(crime|mystery|forensic|court|judge|detective|csi|ncis|cold case|police)\b/.test(meta);
  if (f === 'reality & game') return ch.mainCategory === 'Reality & Game Shows' || /\b(reality|game show|feud|jeopardy|wheel|price is right|survivor|auction|pawn|talent)\b/.test(meta);
  if (f === 'documentaries') return ch.mainCategory === 'Documentary & Science' || ch.category === 'Documentaries';
  if (f === 'kids & family') return ch.mainCategory === 'Kids & Animation' || ch.category === 'Kids' || /\b(kids|cartoon|family|preschool|nick|disney)\b/.test(meta);
  if (f === 'anime') return ch.mainCategory === 'Anime' || /\b(anime|manga|crunchyroll|naruto|one piece|pokemon|dragon ball)\b/.test(meta);
  if (f === 'food & lifestyle') return ch.mainCategory === 'Entertainment & Lifestyle' || /\b(food|cooking|kitchen|chef|home|diy|garden|fashion|travel|lifestyle)\b/.test(meta);
  if (f === 'gaming & tech') return ch.mainCategory === 'Gaming & Tech' || /\b(gaming|esports|twitch|ign|arcade|tech|gadget)\b/.test(meta);
  if (f === 'music') return ch.mainCategory === 'Music & Radio' || /\b(music|mtv|vevo|radio|concert|rock|pop|hip-?hop|jazz|country)\b/.test(meta);
  if (f === 'western & classics') return /\b(western|classic|retro|vintage|noir|oldies|50s|60s|70s|80s|90s|tcm)\b/.test(meta);
  if (f === 'international') return ch.mainCategory === 'International' || /\b(spanish|latino|arabic|french|uk|european|bollywood|asian|world)\b/.test(meta);

  return (
    ch.category.toLowerCase() === f ||
    ch.mainCategory.toLowerCase().includes(f) ||
    ch.subCategory.toLowerCase().includes(f)
  );
}

/**
 * High-speed Indexed Smart Voice & Text Search Engine:
 * 1. Reuses WeakMap-cached normalized strings & tokens for <5ms typing responsiveness.
 * 2. Scores exact matches across Channel Name, Current EPG Show, Upcoming EPG Schedule, Category, Provider, and Description.
 * 3. Automatically falls back to Fuzzy / Semantic Closest Matches when exact text isn't found.
 * 4. Builds a curated "Recommended Alternatives & Similar Shows" list based on top matches + inferred genre/topic affinity.
 */
export function runSmartCatalogSearch(
  channels: LiveChannel[],
  rawQuery: string,
  activeFilter: string = 'All',
  options: { maxMatches?: number; maxRecommendations?: number } = {}
): SmartSearchOutcome {
  const maxMatches = options.maxMatches ?? 80;
  const maxRecommendations = options.maxRecommendations ?? 24;
  const trimmed = rawQuery.trim();
  const normQuery = normalizeText(trimmed);

  const { entries } = getCatalogIndex(channels);
  const filteredPool =
    activeFilter === 'All'
      ? entries
      : entries.filter((e) => entryMatchesFilter(e, activeFilter));

  // Empty query: show top curated channels
  if (!normQuery) {
    const browseMatches: ScoredSearchChannel[] = filteredPool
      .slice(0, maxMatches)
      .map((entry) => ({
        channel: entry.channel,
        score: 50 + entry.qualityBoost,
        badge: entry.channel.hasEpg ? 'On Now' : 'Channel Match',
      }));

    return {
      normalizedQuery: '',
      matchMode: 'browse',
      matches: browseMatches,
      recommendations: [],
      recommendationHeading: 'Recommended Live Channels',
      inferredCategories: [],
    };
  }

  const tokens = tokenize(trimmed);
  const { synonyms, categories: semanticCategories } = expandQuerySemantics(normQuery, tokens);
  const synonymList = Array.from(synonyms);
  const semanticCategorySet = new Set(semanticCategories);

  const directHits: ScoredSearchChannel[] = [];
  const fuzzyHits: ScoredSearchChannel[] = [];

  for (let i = 0; i < filteredPool.length; i += 1) {
    const entry = filteredPool[i];
    const {
      channel: ch,
      nameNorm,
      showNorm,
      descNorm,
      catNorm,
      providerNorm,
      numNorm,
      nameWords,
      showWords,
      metaWords,
      upcomingTitles,
      fullHaystack,
      qualityBoost,
    } = entry;

    let score = 0;
    let badge: MatchReasonBadge = 'Closest Match';
    let matchedProgramTitle: string | undefined;
    let isDirect = false;

    // 1. Direct phrase / channel number matches
    if (nameNorm === normQuery || numNorm === normQuery) {
      score += 180;
      badge = 'Exact Match';
      isDirect = true;
    } else if (nameNorm.startsWith(normQuery) || numNorm.startsWith(normQuery)) {
      score += 135;
      badge = 'Exact Match';
      isDirect = true;
    } else if (nameNorm.includes(normQuery)) {
      score += 110;
      badge = 'Channel Match';
      isDirect = true;
    }

    if (showNorm && showNorm.includes(normQuery)) {
      score += 125;
      if (badge !== 'Exact Match') badge = 'On Now';
      matchedProgramTitle = ch.currentShow;
      isDirect = true;
    }

    for (let u = 0; u < upcomingTitles.length; u += 1) {
      const up = upcomingTitles[u];
      if (up.norm.includes(normQuery) || (normQuery.length >= 4 && up.desc.includes(normQuery))) {
        score += 92;
        if (!isDirect) badge = 'Up Next';
        matchedProgramTitle = matchedProgramTitle ?? up.raw;
        isDirect = true;
        break;
      }
    }

    if (providerNorm.includes(normQuery)) {
      score += 74;
      if (!isDirect) badge = 'Channel Match';
      isDirect = true;
    }

    if (catNorm.includes(normQuery)) {
      score += 68;
      if (!isDirect) badge = 'Topic Match';
      isDirect = true;
    }

    if (normQuery.length >= 3 && descNorm.includes(normQuery)) {
      score += 56;
      if (!isDirect) badge = 'On Now';
      isDirect = true;
    }

    // 2. Multi-token & Fuzzy matching (handles partial queries, word reordering & Alexa typos)
    if (tokens.length > 0) {
      let matchedNameTokens = 0;
      let matchedShowTokens = 0;
      let matchedAnyTokens = 0;
      let tokenScore = 0;

      for (let t = 0; t < tokens.length; t += 1) {
        const tok = tokens[t];
        const nameSim = tokenFuzzyMatchScore(tok, nameWords);
        const showSim = tokenFuzzyMatchScore(tok, showWords);
        const metaSim = tokenFuzzyMatchScore(tok, metaWords);

        let upSim = 0;
        for (let u = 0; u < upcomingTitles.length; u += 1) {
          const up = upcomingTitles[u];
          const s = tokenFuzzyMatchScore(tok, up.words);
          if (s > upSim) {
            upSim = s;
            if (s >= 0.7 && !matchedProgramTitle) matchedProgramTitle = up.raw;
          }
        }

        const bestSim = Math.max(nameSim, showSim, upSim, metaSim * 0.78);
        if (nameSim >= 0.75) matchedNameTokens += 1;
        if (showSim >= 0.75) matchedShowTokens += 1;
        if (bestSim >= 0.6) matchedAnyTokens += 1;

        tokenScore += nameSim * 34 + showSim * 30 + upSim * 22 + metaSim * 15;
      }

      if (matchedAnyTokens === tokens.length) {
        tokenScore += 32;
        if (matchedNameTokens === tokens.length || matchedShowTokens === tokens.length) {
          isDirect = true;
          if (badge === 'Closest Match') {
            badge = matchedShowTokens >= matchedNameTokens ? 'On Now' : 'Channel Match';
          }
        }
      }

      score += tokenScore;
    }

    // 3. Semantic synonym & category expansion scoring
    let semanticScore = 0;
    if (synonymList.length > 0 || semanticCategorySet.size > 0) {
      if (semanticCategorySet.has(ch.mainCategory)) {
        semanticScore += 28;
      }
      let synHits = 0;
      for (let s = 0; s < synonymList.length; s += 1) {
        if (fullHaystack.includes(synonymList[s])) {
          synHits += 1;
        }
      }
      semanticScore += Math.min(44, synHits * 14);
      if (semanticScore >= 28 && badge === 'Closest Match') {
        badge = 'Topic Match';
      }
    }

    const totalScore = score + semanticScore + (score + semanticScore > 0 ? qualityBoost : 0);

    if (isDirect || score >= 48) {
      directHits.push({
        channel: ch,
        score: totalScore,
        badge,
        matchedProgramTitle,
      });
    } else if (totalScore >= 22) {
      fuzzyHits.push({
        channel: ch,
        score: totalScore,
        badge: semanticScore > score ? 'Topic Match' : 'Closest Match',
        matchedProgramTitle,
      });
    }
  }

  directHits.sort((a, b) => b.score - a.score || a.channel.name.localeCompare(b.channel.name));
  fuzzyHits.sort((a, b) => b.score - a.score || a.channel.name.localeCompare(b.channel.name));

  let matchMode: 'direct' | 'closest' = 'direct';
  let primaryMatches: ScoredSearchChannel[] = directHits.slice(0, maxMatches);

  if (primaryMatches.length === 0 && fuzzyHits.length > 0) {
    matchMode = 'closest';
    primaryMatches = fuzzyHits.slice(0, Math.min(24, maxMatches));
  } else if (primaryMatches.length > 0 && primaryMatches.length < 4 && fuzzyHits.length > 0) {
    const usedIds = new Set(primaryMatches.map((m) => m.channel.id));
    const extras = fuzzyHits
      .filter((f) => !usedIds.has(f.channel.id))
      .slice(0, 6 - primaryMatches.length)
      .map((f) => ({ ...f, badge: 'Closest Match' as MatchReasonBadge }));
    primaryMatches = [...primaryMatches, ...extras];
  }

  const matchedIdSet = new Set(primaryMatches.map((m) => m.channel.id));

  // Build affinity profile for Recommended Alternatives & Similar Shows
  const categoryWeights = new Map<MainCategory, number>();
  const subCategoryWeights = new Map<string, number>();
  const showKeywords = new Set<string>(tokens);

  for (const cat of semanticCategories) {
    categoryWeights.set(cat, (categoryWeights.get(cat) ?? 0) + 42);
  }
  for (const syn of synonymList) {
    showKeywords.add(syn);
  }

  for (const hit of primaryMatches.slice(0, 8)) {
    const ch = hit.channel;
    categoryWeights.set(ch.mainCategory, (categoryWeights.get(ch.mainCategory) ?? 0) + 26);
    if (ch.subCategory && ch.subCategory !== 'General') {
      subCategoryWeights.set(ch.subCategory, (subCategoryWeights.get(ch.subCategory) ?? 0) + 22);
    }
    for (const kw of tokenize(`${ch.currentShow} ${ch.name}`).slice(0, 4)) {
      if (kw.length >= 4) showKeywords.add(kw);
    }
  }

  const inferredCategories = Array.from(categoryWeights.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([cat]) => cat)
    .slice(0, 3);

  const keywordList = Array.from(showKeywords).filter((kw) => kw.length >= 3);
  const recCandidates: { entry: IndexedChannelEntry; score: number; badge: MatchReasonBadge }[] = [];

  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i];
    const ch = entry.channel;
    if (matchedIdSet.has(ch.id)) continue;

    let recScore = entry.qualityBoost;
    let recBadge: MatchReasonBadge = 'Recommended';

    const catWeight = categoryWeights.get(ch.mainCategory) ?? 0;
    const subWeight = subCategoryWeights.get(ch.subCategory) ?? 0;

    if (subWeight > 0) {
      recScore += 48 + Math.min(20, subWeight);
      recBadge = 'Similar Show';
    } else if (catWeight > 0) {
      recScore += 32 + Math.min(18, catWeight * 0.6);
      recBadge = 'Same Category';
    }

    let kwHits = 0;
    for (let k = 0; k < keywordList.length; k += 1) {
      if (entry.fullHaystack.includes(keywordList[k])) {
        kwHits += 1;
      }
    }
    if (kwHits > 0) {
      recScore += Math.min(40, kwHits * 14);
      recBadge = 'Similar Show';
    }

    if (ch.hasEpg && ch.currentShow) {
      recScore += 8;
    }

    recCandidates.push({
      entry,
      score: recScore,
      badge: recBadge,
    });
  }

  recCandidates.sort(
    (a, b) => b.score - a.score || a.entry.channel.name.localeCompare(b.entry.channel.name)
  );

  const recommendations: ScoredSearchChannel[] = [];
  const namePrefixSeen = new Map<string, number>();
  for (let i = 0; i < recCandidates.length; i += 1) {
    if (recommendations.length >= maxRecommendations) break;
    const cand = recCandidates[i];
    const prefix = cand.entry.namePrefix;
    const count = namePrefixSeen.get(prefix) ?? 0;
    if (count >= 2 && recCandidates.length > maxRecommendations * 2) continue;
    namePrefixSeen.set(prefix, count + 1);
    recommendations.push({
      channel: cand.entry.channel,
      score: cand.score,
      badge: cand.badge,
    });
  }

  const recommendationHeading =
    inferredCategories.length > 0
      ? `Recommended Alternatives & Similar Shows in ${inferredCategories[0]}`
      : primaryMatches.length > 0
        ? 'Recommended Alternatives & Similar Shows'
        : 'Recommended Live Alternatives & Similar Shows';

  return {
    normalizedQuery: trimmed,
    matchMode: primaryMatches.length > 0 ? matchMode : 'closest',
    matches: primaryMatches,
    recommendations,
    recommendationHeading,
    inferredCategories,
  };
}
