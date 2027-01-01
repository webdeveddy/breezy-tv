import type { LiveChannel } from '../data/catalog';
import type { MainCategory } from './categoryNormalizer';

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
    categories: ['Movies', 'TV Series & 24/7', 'Entertainment & Lifestyle'],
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
    categories: ['TV Series & 24/7', 'Documentary & Science', 'Movies'],
  },
  {
    triggers: ['movie', 'movies', 'film', 'films', 'cinema', 'flicks'],
    synonyms: ['movies', 'cinema', 'film', 'action', 'comedy', 'drama', 'thriller'],
    categories: ['Movies'],
  },
  {
    triggers: ['series', 'sitcoms', 'episodes', 'binge', 'marathon', '24/7', '247'],
    synonyms: ['series', '24/7', 'sitcom', 'drama', 'comedy', 'episodes'],
    categories: ['TV Series & 24/7'],
  },
  {
    triggers: ['kids', 'cartoon', 'cartoons', 'anime', 'animation', 'toons', 'family', 'nick', 'disney', 'pbs'],
    synonyms: ['kids', 'cartoon', 'animation', 'anime', 'family', 'nick', 'toons', 'children'],
    categories: ['Kids & Animation'],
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
    triggers: ['cooking', 'food', 'kitchen', 'chef', 'baking', 'recipe', 'culinary', 'home', 'garden', 'diy', 'travel', 'lifestyle', 'reality', 'game show', 'gameshow'],
    synonyms: ['food', 'cooking', 'kitchen', 'chef', 'home', 'travel', 'lifestyle', 'reality', 'game'],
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
    triggers: ['spanish', 'espanol', 'español', 'latino', 'noticias', 'deportes', 'telemundo', 'univision', 'arabic', 'french', 'francais', 'international', 'canada', 'uk', 'british'],
    synonyms: ['spanish', 'latino', 'noticias', 'arabic', 'french', 'international', 'world'],
    categories: ['International', 'News & Business'],
  },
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
  for (const w of targetWords) {
    if (w === queryToken) return 1.0;
    if (w.startsWith(queryToken) && queryToken.length >= 3) {
      best = Math.max(best, 0.85);
      continue;
    }
    if (queryToken.startsWith(w) && w.length >= 4) {
      best = Math.max(best, 0.72);
      continue;
    }
    if (w.includes(queryToken) && queryToken.length >= 4) {
      best = Math.max(best, 0.7);
      continue;
    }
    if (queryToken.length >= 4 && w.length >= 4) {
      const allowed = queryToken.length >= 6 ? 2 : 1;
      const dist = boundedEditDistance(queryToken, w, allowed);
      if (dist <= allowed) {
        best = Math.max(best, dist === 1 ? 0.65 : 0.45);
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

function channelQualityBoost(ch: LiveChannel): number {
  let boost = 0;
  if (ch.hasEpg) boost += 6;
  if (ch.logo) boost += 4;
  if (ch.streamSources.length > 1) boost += 2;
  return boost;
}

/**
 * Smart Voice & Text Search Engine:
 * 1. Scores exact matches across Channel Name, Current EPG Show, Upcoming EPG Schedule, Category, Provider, and Description.
 * 2. Automatically falls back to Fuzzy / Semantic Closest Matches when exact text isn't found (e.g. Alexa speech variations).
 * 3. Builds a curated "Recommended Alternatives & Similar Shows" list based on top matches + inferred genre/topic affinity.
 */
export function runSmartCatalogSearch(
  channels: LiveChannel[],
  rawQuery: string,
  activeFilter: string = 'All',
  options: { maxMatches?: number; maxRecommendations?: number } = {}
): SmartSearchOutcome {
  const maxMatches = options.maxMatches ?? 36;
  const maxRecommendations = options.maxRecommendations ?? 18;
  const trimmed = rawQuery.trim();
  const normQuery = normalizeText(trimmed);

  const filterMatchesChannel = (ch: LiveChannel): boolean => {
    if (activeFilter === 'All') return true;
    const f = activeFilter.toLowerCase();
    return (
      ch.category.toLowerCase() === f ||
      ch.mainCategory.toLowerCase().includes(f) ||
      ch.subCategory.toLowerCase().includes(f)
    );
  };

  const filteredPool = channels.filter(filterMatchesChannel);

  // Empty query: show top curated channels
  if (!normQuery) {
    const browseMatches: ScoredSearchChannel[] = filteredPool
      .slice(0, maxMatches)
      .map((ch) => ({
        channel: ch,
        score: 50 + channelQualityBoost(ch),
        badge: ch.hasEpg ? 'On Now' : 'Channel Match',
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

  const directHits: ScoredSearchChannel[] = [];
  const fuzzyHits: ScoredSearchChannel[] = [];

  for (const ch of filteredPool) {
    const nameNorm = normalizeText(ch.name);
    const showNorm = normalizeText(ch.currentShow);
    const descNorm = normalizeText(ch.description);
    const catNorm = normalizeText(`${ch.mainCategory} ${ch.subCategory} ${ch.category}`);
    const providerNorm = normalizeText(`${ch.sourceName ?? ''} ${ch.groupTitle ?? ''}`);
    const numNorm = ch.number.toLowerCase();

    const nameWords = nameNorm.split(' ').filter(Boolean);
    const showWords = showNorm.split(' ').filter(Boolean);
    const upcomingTitles = ch.programs
      .filter((p) => !p.isLive)
      .map((p) => ({ raw: p.title, norm: normalizeText(p.title), desc: normalizeText(p.description) }));
    const metaWords = normalizeText(`${catNorm} ${providerNorm} ${descNorm}`).split(' ').filter(Boolean);

    let score = 0;
    let badge: MatchReasonBadge = 'Closest Match';
    let matchedProgramTitle: string | undefined;
    let isDirect = false;

    // 1. Direct phrase / channel number matches
    if (nameNorm === normQuery || numNorm === normQuery) {
      score += 180;
      badge = 'Exact Match';
      isDirect = true;
    } else if (nameNorm.startsWith(normQuery)) {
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

    // Check upcoming EPG schedule titles/descriptions
    for (const up of upcomingTitles) {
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

    if (descNorm.includes(normQuery) && normQuery.length >= 3) {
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

      for (const tok of tokens) {
        const nameSim = tokenFuzzyMatchScore(tok, nameWords);
        const showSim = tokenFuzzyMatchScore(tok, showWords);
        const metaSim = tokenFuzzyMatchScore(tok, metaWords);

        let upSim = 0;
        for (const up of upcomingTitles) {
          const s = tokenFuzzyMatchScore(tok, up.norm.split(' ').filter(Boolean));
          if (s > upSim) {
            upSim = s;
            if (s >= 0.7 && !matchedProgramTitle) matchedProgramTitle = up.raw;
          }
        }

        const bestSim = Math.max(nameSim, showSim, upSim, metaSim * 0.78);
        if (nameSim >= 0.75) matchedNameTokens += 1;
        if (showSim >= 0.75) matchedShowTokens += 1;
        if (bestSim >= 0.6) matchedAnyTokens += 1;

        tokenScore +=
          nameSim * 34 + showSim * 30 + upSim * 22 + metaSim * 15;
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
    if (synonyms.size > 0 || semanticCategories.length > 0) {
      if (semanticCategories.includes(ch.mainCategory)) {
        semanticScore += 28;
      }
      const haystack = `${nameNorm} ${showNorm} ${catNorm} ${descNorm}`;
      let synHits = 0;
      for (const syn of synonyms) {
        if (haystack.includes(syn)) {
          synHits += 1;
        }
      }
      semanticScore += Math.min(44, synHits * 14);
      if (semanticScore >= 28 && badge === 'Closest Match') {
        badge = 'Topic Match';
      }
    }

    const totalScore = score + semanticScore + (score + semanticScore > 0 ? channelQualityBoost(ch) : 0);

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

  // If direct matches are sparse (< 4) and fuzzy/closest matches exist, blend top closest hits or switch to closest mode
  if (primaryMatches.length === 0 && fuzzyHits.length > 0) {
    matchMode = 'closest';
    primaryMatches = fuzzyHits.slice(0, Math.min(18, maxMatches));
  } else if (primaryMatches.length > 0 && primaryMatches.length < 4 && fuzzyHits.length > 0) {
    const usedIds = new Set(primaryMatches.map((m) => m.channel.id));
    const extras = fuzzyHits
      .filter((f) => !usedIds.has(f.channel.id))
      .slice(0, 6 - primaryMatches.length)
      .map((f) => ({ ...f, badge: 'Closest Match' as MatchReasonBadge }));
    primaryMatches = [...primaryMatches, ...extras];
  }

  // If STILL zero matches (e.g. searching a niche title not currently airing on live channels),
  // surface the highest-quality live channels matching any inferred category or top popular live shows
  // under Recommendations so the user is never stuck on an empty screen.
  const matchedIdSet = new Set(primaryMatches.map((m) => m.channel.id));

  // Build affinity profile for Recommended Alternatives & Similar Shows
  const categoryWeights = new Map<MainCategory, number>();
  const subCategoryWeights = new Map<string, number>();
  const showKeywords = new Set<string>(tokens);

  for (const cat of semanticCategories) {
    categoryWeights.set(cat, (categoryWeights.get(cat) ?? 0) + 42);
  }
  for (const syn of synonyms) {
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

  // Score ALL non-matched channels across the full catalog (even if user had a narrow filter tab)
  // so Recommended Alternatives & Similar Shows are always rich and genuinely helpful.
  const recCandidates: ScoredSearchChannel[] = [];

  for (const ch of channels) {
    if (matchedIdSet.has(ch.id)) continue;

    let recScore = channelQualityBoost(ch);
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

    // Check shared show/description keywords with matched shows or spoken query
    const hay = normalizeText(`${ch.name} ${ch.currentShow} ${ch.description} ${ch.subCategory}`);
    let kwHits = 0;
    for (const kw of showKeywords) {
      if (kw.length >= 3 && hay.includes(kw)) {
        kwHits += 1;
      }
    }
    if (kwHits > 0) {
      recScore += Math.min(40, kwHits * 14);
      recBadge = 'Similar Show';
    }

    // Mild boost if channel is airing a live EPG programme right now
    if (ch.hasEpg && ch.currentShow) {
      recScore += 8;
    }

    recCandidates.push({
      channel: ch,
      score: recScore,
      badge: recBadge,
    });
  }

  recCandidates.sort((a, b) => b.score - a.score || a.channel.name.localeCompare(b.channel.name));

  // Keep variety across providers/subcategories so recommendations don't repeat 12 near-identical feeds
  const recommendations: ScoredSearchChannel[] = [];
  const namePrefixSeen = new Map<string, number>();
  for (const cand of recCandidates) {
    if (recommendations.length >= maxRecommendations) break;
    const prefix = normalizeText(cand.channel.name).split(' ').slice(0, 2).join(' ');
    const count = namePrefixSeen.get(prefix) ?? 0;
    if (count >= 2 && recCandidates.length > maxRecommendations * 2) continue;
    namePrefixSeen.set(prefix, count + 1);
    recommendations.push(cand);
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
