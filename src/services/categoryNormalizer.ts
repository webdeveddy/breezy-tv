import type { ChannelCategory } from '../data/defaultSources';

export const MAIN_CATEGORIES = [
  'Live TV',
  'Sports',
  'Movies',
  'TV Series & 24/7',
  'News & Business',
  'Kids & Animation',
  'Documentary & Science',
  'Entertainment & Lifestyle',
  'Music & Radio',
  'International',
] as const;

export type MainCategory = (typeof MAIN_CATEGORIES)[number];

export interface NormalizedCategoryResult {
  mainCategory: MainCategory;
  subCategory: string;
  legacyCategory: ChannelCategory;
}

export const SUB_CATEGORIES_BY_MAIN: Record<MainCategory, readonly string[]> = {
  'Live TV': ['Local & Broadcast', 'Public TV', 'FAST Featured', 'General Live'],
  Sports: [
    'Football & Soccer',
    'Basketball & NBA',
    'Hockey & NHL',
    'Combat & MMA',
    'Motorsports & F1',
    'Golf, Tennis & Outdoor',
    'General Sports',
  ],
  Movies: [
    'Action & Thriller',
    'Comedy & Rom-Com',
    'Drama & Prestige',
    'Sci-Fi & Horror',
    'Western & Classics',
    'Indie & World Cinema',
    'General Movies',
  ],
  'TV Series & 24/7': [
    '24/7 Sitcoms & Comedy',
    'Crime & Drama Series',
    'Sci-Fi & Fantasy Series',
    'Classic TV & Retro',
    'Reality & Game Shows',
    '24/7 Binge Channels',
  ],
  'News & Business': [
    'Global News',
    'North America News',
    'Finance & Business',
    'Weather & Traffic',
    'Politics & Parliament',
  ],
  'Kids & Animation': [
    'Cartoons & Toons',
    'Preschool & Learning',
    'Anime',
    'Family & Youth',
  ],
  'Documentary & Science': [
    'Nature & Wildlife',
    'Science & Space',
    'History & Biography',
    'True Crime & Mystery',
    'Travel & Culture',
  ],
  'Entertainment & Lifestyle': [
    'Food & Cooking',
    'Home, DIY & Design',
    'Comedy & Stand-Up',
    'Gaming & Esports',
    'Pop Culture & Talk',
  ],
  'Music & Radio': [
    'Pop & Hits',
    'Rock & Indie',
    'Hip-Hop & R&B',
    'Classical, Jazz & Chill',
    'Music Videos & Radio',
  ],
  International: [
    'Spanish & Latino',
    'Arabic & Middle East',
    'UK & European',
    'Canadian & French',
    'Asian & Global',
  ],
};

// Pre-compiled pattern sets for zero-jank classification across thousands of channels
const RE_INTL_SPANISH =
  /\b(spanish|espa[nñ]ol|latino|telemundo|univision|tve|antena 3|telecinco|azteca|caracol|rcn|noticias|deportes|cine latino|pel[ií]culas|mexico|colombia|argentina|chile)\b/i;
const RE_INTL_ARABIC =
  /\b(arabic|arabia|al jazeera arabic|alarabiya|mbc|rotana|osn|dubai|abu dhabi|sharjah|qatar|kuwait|egypt|lebanon|maroc|tunisia|syria)\b/i;
const RE_INTL_FRENCH_CA =
  /\b(fran[cç]ais|french|qu[eé]bec|ici rdi|ici t[eé]l[eé]|tva|tv5|france 2|france 3|tf1|arte|euronews fr|rtbf|rts)\b/i;
const RE_INTL_UK_EU =
  /\b(bbc|itv|channel 4|channel 5|uktv|sky uk|gb news|ard|zdf|rtl|rai|mediaset|deutsch|italian|polish|turkish|dutch|greek|portuguese|swedish|norwegian)\b/i;
const RE_INTL_ASIAN =
  /\b(nhk|kbs|sbs|mbc korea|tvb|cctv|cgtn|ndtv|zee|sony india|aaj tak|bollywood|hindi|tamil|punjabi|korean|japanese|chinese|vietnamese|tagalog|filipino)\b/i;

const RE_MUSIC =
  /\b(music|mtv|vh1|vevo|stingray|qello|concert|radio|fm|hits|rock|jazz|classical|hip-?hop|rap|r&b|country music|reggae|edm|lofi|chillout|karaoke|clubbing|trace urban|mezzo)\b/i;

const RE_KIDS =
  /\b(kid|kids|children|cartoon|anime|junior|nick|nickelodeon|disney|pbs kids|toon|baby|cocomelon|pokemon|teletubbies|sesame|crunchyroll|boomerang|cbeebies|cbbc|treehouse|family jr|animation)\b/i;

const RE_SPORTS =
  /\b(sport|sports|espn|nfl|nba|mlb|nhl|soccer|football|fifa|uefa|premier league|la liga|champions league|tennis|golf|pga|racing|f1|formula 1|nascar|motogp|motor|ufc|mma|boxing|fight|wrestling|wwe|cricket|tsn|sportsnet|dazn|bein|fox sports|cbs sports|billiards|surf|poker|outdoor|hunting|fishing)\b/i;

const RE_NEWS =
  /\b(news|cnn|msnbc|fox news|euronews|sky news|france 24|dw |nhk world|al jazeera|cbc news|ctv news|global news|abc news|cbs news|nbc news|bloomberg|cnbc|cheddar|finance|business|market|weather|accuweather|meteo|politics|c-?span|cpac|parliament|rt |cgtn|wion)\b/i;

const RE_DOC =
  /\b(doc|documentary|documentaries|nature|wildlife|science|space|nasa|history|discovery|nat geo|national geographic|earth|smithsonian|biography|true crime|forensic|mystery|investigation|cold case|travel|expedition|ocean|planet|curiosity|nova)\b/i;

const RE_MOVIES =
  /\b(movie|movies|cinema|film|films|cine|flicks|box office|hallmark|blockbuster|indie film|horror|thriller|sci-?fi movies|western|classic movies|action movies|romance|rom-?com|hbo|showtime|starz|mgm|paramount movie|miramax|shout!? factory|gravitas)\b/i;

const RE_SERIES_247 =
  /\b(24\/7|24x7|series|sitcom|drama tv|classic tv|retro tv|binge|marathon|episodes|soap|telenovela|game show|reality|csi|ncis|star trek|doctor who|baywatch|degrassi|midsomer|antiques roadshow|judge|court tv|hell'?s kitchen|deal or no deal|jeopardy|wheel of fortune|price is right|feud)\b/i;

const RE_LIFESTYLE =
  /\b(food|cooking|kitchen|chef|tasty|culinary|bake|home|hgtv|diy|design|garden|real estate|property|fashion|style|beauty|fitness|yoga|wellness|comedy|stand-?up|laugh|gaming|esports|ign|twitch|gameplay|pop culture|celebrity|entertainment|talk show|late night|lifestyle|viral|failarmy|pet collective|people are awesome)\b/i;

const RE_BROADCAST =
  /\b(abc|cbs|nbc|fox|pbs|cw|cbc|ctv|global|citytv|local|broadcast|public tv|hdhomerun|ota|antenna|channel \d+)\b/i;

function classifySportsSub(hay: string): string {
  if (/\b(soccer|football|fifa|uefa|premier|la liga|bundesliga|serie a|mls|champions|bein|gol)\b/i.test(hay)) {
    return 'Football & Soccer';
  }
  if (/\b(nba|basketball|ncaa|wnba)\b/i.test(hay)) return 'Basketball & NBA';
  if (/\b(nhl|hockey|ahl)\b/i.test(hay)) return 'Hockey & NHL';
  if (/\b(ufc|mma|boxing|fight|bellator|pfl|wwe|wrestling|kickbox|karate|glory)\b/i.test(hay)) {
    return 'Combat & MMA';
  }
  if (/\b(f1|formula|nascar|motor|racing|rally|drift|motogp|indycar|auto|speed)\b/i.test(hay)) {
    return 'Motorsports & F1';
  }
  if (/\b(golf|pga|tennis|surf|ski|outdoor|fishing|hunting|cycling|billiards|poker)\b/i.test(hay)) {
    return 'Golf, Tennis & Outdoor';
  }
  return 'General Sports';
}

function classifyMoviesSub(hay: string): string {
  if (/\b(action|thriller|martial|spy|war|adventure)\b/i.test(hay)) return 'Action & Thriller';
  if (/\b(comedy|rom-?com|romance|love|hallmark|laugh)\b/i.test(hay)) return 'Comedy & Rom-Com';
  if (/\b(sci-?fi|horror|terror|fright|fantasy|zombie|slasher|monster)\b/i.test(hay)) {
    return 'Sci-Fi & Horror';
  }
  if (/\b(western|classic|retro|vintage|noir|golden age|50s|60s|70s|80s|90s)\b/i.test(hay)) {
    return 'Western & Classics';
  }
  if (/\b(indie|world|foreign|festival|arthouse|criterion|sundance)\b/i.test(hay)) {
    return 'Indie & World Cinema';
  }
  if (/\b(drama|prestige|award|oscar|cinema|film)\b/i.test(hay)) return 'Drama & Prestige';
  return 'General Movies';
}

function classifySeriesSub(hay: string): string {
  if (/\b(sitcom|comedy|laugh|funny)\b/i.test(hay)) return '24/7 Sitcoms & Comedy';
  if (/\b(crime|csi|ncis|detective|law|court|police|forensic|drama|midsomer)\b/i.test(hay)) {
    return 'Crime & Drama Series';
  }
  if (/\b(sci-?fi|star trek|doctor who|fantasy|stargate|supernatural)\b/i.test(hay)) {
    return 'Sci-Fi & Fantasy Series';
  }
  if (/\b(classic|retro|vintage|oldies|throwback|70s|80s|90s)\b/i.test(hay)) {
    return 'Classic TV & Retro';
  }
  if (/\b(reality|game show|feud|jeopardy|wheel|price is right|deal or no deal|hell'?s kitchen|survivor|competition)\b/i.test(hay)) {
    return 'Reality & Game Shows';
  }
  return '24/7 Binge Channels';
}

function classifyNewsSub(hay: string): string {
  if (/\b(bloomberg|cnbc|finance|business|market|stock|economy|cheddar|yahoo finance)\b/i.test(hay)) {
    return 'Finance & Business';
  }
  if (/\b(weather|accuweather|meteo|storm|radar|traffic)\b/i.test(hay)) return 'Weather & Traffic';
  if (/\b(c-?span|cpac|parliament|congress|senate|politic|government)\b/i.test(hay)) {
    return 'Politics & Parliament';
  }
  if (/\b(cbc|ctv|global news|abc news|cbs news|nbc news|fox news|cnn|msnbc|usa|canada|local news)\b/i.test(hay)) {
    return 'North America News';
  }
  return 'Global News';
}

function classifyKidsSub(hay: string): string {
  if (/\b(anime|crunchyroll|naruto|one piece|yu-?gi-?oh|pokemon|dragon ball|manga)\b/i.test(hay)) {
    return 'Anime';
  }
  if (/\b(baby|preschool|toddler|cocomelon|sesame|pbs kids|cbeebies|learning|educational|teletubbies|treehouse)\b/i.test(hay)) {
    return 'Preschool & Learning';
  }
  if (/\b(cartoon|toon|nick|boomerang|animation|looney|sponge|garfield)\b/i.test(hay)) {
    return 'Cartoons & Toons';
  }
  return 'Family & Youth';
}

function classifyDocSub(hay: string): string {
  if (/\b(nature|wildlife|animal|ocean|earth|planet|national geographic|nat geo|love nature)\b/i.test(hay)) {
    return 'Nature & Wildlife';
  }
  if (/\b(science|space|nasa|tech|physics|cosmos|nova|curiosity|discovery)\b/i.test(hay)) {
    return 'Science & Space';
  }
  if (/\b(history|war|biography|ancient|smithsonian|military|timeline|heritage)\b/i.test(hay)) {
    return 'History & Biography';
  }
  if (/\b(crime|forensic|mystery|cold case|investigation|unsolved|murder|detective)\b/i.test(hay)) {
    return 'True Crime & Mystery';
  }
  return 'Travel & Culture';
}

function classifyLifestyleSub(hay: string): string {
  if (/\b(food|cooking|kitchen|chef|tasty|culinary|bake|bon app|gordon)\b/i.test(hay)) {
    return 'Food & Cooking';
  }
  if (/\b(home|hgtv|diy|design|garden|real estate|property|tiny house|renovat)\b/i.test(hay)) {
    return 'Home, DIY & Design';
  }
  if (/\b(comedy|stand-?up|laugh|failarmy|just for laughs|dry bar)\b/i.test(hay)) {
    return 'Comedy & Stand-Up';
  }
  if (/\b(gaming|esports|ign|gameplay|gamer|arcade|minecraft|roblox)\b/i.test(hay)) {
    return 'Gaming & Esports';
  }
  return 'Pop Culture & Talk';
}

function classifyMusicSub(hay: string): string {
  if (/\b(rock|indie|metal|punk|alternative|classic rock)\b/i.test(hay)) return 'Rock & Indie';
  if (/\b(hip-?hop|rap|r&b|urban|soul|reggae|afrobeat)\b/i.test(hay)) return 'Hip-Hop & R&B';
  if (/\b(classical|jazz|chill|lofi|ambient|acoustic|opera|mezzo|piano)\b/i.test(hay)) {
    return 'Classical, Jazz & Chill';
  }
  if (/\b(pop|hits|top 40|chart|dance|edm|party|80s|90s|2000s)\b/i.test(hay)) return 'Pop & Hits';
  return 'Music Videos & Radio';
}

function classifyInternationalSub(hay: string): string {
  if (RE_INTL_SPANISH.test(hay)) return 'Spanish & Latino';
  if (RE_INTL_ARABIC.test(hay)) return 'Arabic & Middle East';
  if (RE_INTL_FRENCH_CA.test(hay)) return 'Canadian & French';
  if (RE_INTL_UK_EU.test(hay)) return 'UK & European';
  return 'Asian & Global';
}

export function mainCategoryToLegacy(main: MainCategory): ChannelCategory {
  switch (main) {
    case 'News & Business':
      return 'News';
    case 'Sports':
      return 'Sports';
    case 'Kids & Animation':
      return 'Kids';
    case 'Movies':
      return 'Movies';
    case 'Documentary & Science':
      return 'Documentaries';
    default:
      return 'Entertainment';
  }
}

/**
 * 2-Tier Category & Sub-Category Engine.
 * Normalizes messy M3U/Xtream/Stalker group titles into 10 clean Main Categories
 * and granular Sub-Categories while retaining backwards-compatible legacy categories.
 */
export function normalizeChannelCategory(params: {
  groupTitle?: string;
  channelName: string;
  sourceName?: string;
  sourceId?: string;
  defaultCategory?: ChannelCategory;
}): NormalizedCategoryResult {
  const group = params.groupTitle ?? '';
  const source = params.sourceName ?? '';
  const sourceId = params.sourceId ?? '';
  const hay = `${group} ${params.channelName}`.toLowerCase();
  const fullHay = `${group} ${params.channelName} ${source}`.toLowerCase();

  // Explicit language packs route to International first unless clearly sports/news
  if (sourceId === 'm3u-codes-spanish' || sourceId === 'm3u-codes-arabic') {
    return {
      mainCategory: 'International',
      subCategory: sourceId === 'm3u-codes-spanish' ? 'Spanish & Latino' : 'Arabic & Middle East',
      legacyCategory: 'Entertainment',
    };
  }

  // Respect explicit pack defaultCategory if provided (e.g. iptv-org-sports, m3u-codes-football)
  if (params.defaultCategory === 'Sports') {
    return {
      mainCategory: 'Sports',
      subCategory: classifySportsSub(fullHay),
      legacyCategory: 'Sports',
    };
  }
  if (params.defaultCategory === 'News') {
    return {
      mainCategory: 'News & Business',
      subCategory: classifyNewsSub(fullHay),
      legacyCategory: 'News',
    };
  }
  if (params.defaultCategory === 'Kids') {
    return {
      mainCategory: 'Kids & Animation',
      subCategory: classifyKidsSub(fullHay),
      legacyCategory: 'Kids',
    };
  }
  if (params.defaultCategory === 'Movies') {
    return {
      mainCategory: 'Movies',
      subCategory: classifyMoviesSub(fullHay),
      legacyCategory: 'Movies',
    };
  }
  if (params.defaultCategory === 'Documentaries') {
    return {
      mainCategory: 'Documentary & Science',
      subCategory: classifyDocSub(fullHay),
      legacyCategory: 'Documentaries',
    };
  }

  // Primary semantic match order
  if (RE_SPORTS.test(hay)) {
    return {
      mainCategory: 'Sports',
      subCategory: classifySportsSub(fullHay),
      legacyCategory: 'Sports',
    };
  }

  if (RE_KIDS.test(hay)) {
    return {
      mainCategory: 'Kids & Animation',
      subCategory: classifyKidsSub(fullHay),
      legacyCategory: 'Kids',
    };
  }

  if (RE_MUSIC.test(hay)) {
    return {
      mainCategory: 'Music & Radio',
      subCategory: classifyMusicSub(fullHay),
      legacyCategory: 'Entertainment',
    };
  }

  if (RE_NEWS.test(hay)) {
    return {
      mainCategory: 'News & Business',
      subCategory: classifyNewsSub(fullHay),
      legacyCategory: 'News',
    };
  }

  if (RE_DOC.test(hay)) {
    return {
      mainCategory: 'Documentary & Science',
      subCategory: classifyDocSub(fullHay),
      legacyCategory: 'Documentaries',
    };
  }

  if (RE_MOVIES.test(hay)) {
    return {
      mainCategory: 'Movies',
      subCategory: classifyMoviesSub(fullHay),
      legacyCategory: 'Movies',
    };
  }

  if (RE_SERIES_247.test(hay)) {
    return {
      mainCategory: 'TV Series & 24/7',
      subCategory: classifySeriesSub(fullHay),
      legacyCategory: 'Entertainment',
    };
  }

  if (RE_LIFESTYLE.test(hay)) {
    return {
      mainCategory: 'Entertainment & Lifestyle',
      subCategory: classifyLifestyleSub(fullHay),
      legacyCategory: 'Entertainment',
    };
  }

  if (
    RE_INTL_SPANISH.test(hay) ||
    RE_INTL_ARABIC.test(hay) ||
    RE_INTL_FRENCH_CA.test(hay) ||
    RE_INTL_ASIAN.test(hay) ||
    sourceId === 'iptv-org-uk'
  ) {
    return {
      mainCategory: 'International',
      subCategory: classifyInternationalSub(fullHay),
      legacyCategory: 'Entertainment',
    };
  }

  // Fallback into Live TV with clean sub-category
  const isFast = /pluto|plex|samsung|roku/i.test(source);
  const sub = RE_BROADCAST.test(hay)
    ? /pbs|public|cbc/i.test(hay)
      ? 'Public TV'
      : 'Local & Broadcast'
    : isFast
      ? 'FAST Featured'
      : 'General Live';

  return {
    mainCategory: 'Live TV',
    subCategory: sub,
    legacyCategory: 'Entertainment',
  };
}
