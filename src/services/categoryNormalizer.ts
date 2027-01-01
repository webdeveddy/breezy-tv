import type { ChannelCategory } from '../data/defaultSources';

export const MAIN_CATEGORIES = [
  'Live TV',
  'Movies',
  'TV Series & 24/7',
  'Sports',
  'News & Business',
  'Comedy',
  'Crime & Mystery',
  'Reality & Game Shows',
  'Kids & Animation',
  'Anime',
  'Documentary & Science',
  'Entertainment & Lifestyle',
  'Gaming & Tech',
  'Music & Radio',
  'Faith & Wellness',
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
  Movies: [
    'Action',
    'Thriller & Suspense',
    'Comedy',
    'Romance & Rom-Com',
    'Drama & Prestige',
    'Horror',
    'Sci-Fi & Fantasy',
    'Crime & Mystery',
    'Adventure & Family',
    'Western',
    'War & History',
    'Classics & Retro',
    'Indie & Foreign',
    'General Movies',
  ],
  'TV Series & 24/7': [
    'Sitcoms & Comedy',
    'Crime & Detective',
    'Drama Series',
    'Sci-Fi & Fantasy',
    'Action & Adventure',
    'Classic TV & Retro',
    'Soap & Telenovela',
    '24/7 Binge Channels',
  ],
  Sports: [
    'Football & Soccer',
    'American Football & NFL',
    'Basketball & NBA',
    'Baseball & MLB',
    'Hockey & NHL',
    'Combat, MMA & Boxing',
    'Wrestling',
    'Motorsports & F1',
    'Golf & Tennis',
    'Cricket & Rugby',
    'Extreme & Outdoor',
    'General Sports',
  ],
  'News & Business': [
    'Global News',
    'North America News',
    'Finance & Business',
    'Weather & Traffic',
    'Politics & Parliament',
    'Tech & Science News',
  ],
  Comedy: [
    'Stand-Up & Improv',
    'Sitcoms & Sketch',
    'Late Night & Talk',
    'Viral & Pranks',
  ],
  'Crime & Mystery': [
    'True Crime',
    'Court & Legal',
    'Forensics & Cold Cases',
    'Detective & Investigation',
  ],
  'Reality & Game Shows': [
    'Game Shows & Trivia',
    'Competition & Talent',
    'Dating & Drama',
    'Survival & Auction',
  ],
  'Kids & Animation': [
    'Cartoons & Toons',
    'Preschool & Learning',
    'Family & Youth',
    'Teen & Live-Action',
  ],
  Anime: [
    'Action & Shonen',
    'Classic & Retro Anime',
    'Fantasy & Sci-Fi Anime',
    '24/7 Anime Channels',
  ],
  'Documentary & Science': [
    'Nature & Wildlife',
    'Science & Space',
    'History & War',
    'Biography & Culture',
    'Travel & Adventure',
    'Paranormal & Unexplained',
  ],
  'Entertainment & Lifestyle': [
    'Food & Cooking',
    'Home, DIY & Garden',
    'Fashion & Beauty',
    'Health & Fitness',
    'Automotive & Motors',
    'Pets & Animals',
    'Pop Culture & Talk',
  ],
  'Gaming & Tech': [
    'Esports & Pro Gaming',
    'Streaming & Let’s Play',
    'Retro & Arcade',
    'Tech & Gadgets',
  ],
  'Music & Radio': [
    'Pop & Top 40',
    'Rock & Alternative',
    'Hip-Hop & R&B',
    'Country & Folk',
    'Electronic & Dance',
    'Classical, Jazz & Chill',
    'Latin & World Music',
    'Music Videos & Radio',
  ],
  'Faith & Wellness': [
    'Faith & Inspirational',
    'Mindfulness & Relax',
    'Education & Community',
  ],
  International: [
    'Spanish & Latino',
    'Arabic & Middle East',
    'UK & European',
    'Canadian & French',
    'South Asian & Bollywood',
    'East Asian',
    'Global World TV',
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
const RE_INTL_SOUTH_ASIAN =
  /\b(ndtv|zee|sony india|aaj tak|bollywood|hindi|tamil|telugu|punjabi|urdu|bengali|india|pakistan|desi|star plus|colors tv)\b/i;
const RE_INTL_EAST_ASIAN =
  /\b(nhk|kbs|sbs|mbc korea|tvb|cctv|cgtn|korean|japanese|chinese|mandarin|cantonese|vietnamese|tagalog|filipino|thai|k-?drama|k-?pop)\b/i;

const RE_ANIME =
  /\b(anime|crunchyroll|hidive|retrocrush|naruto|one piece|yu-?gi-?oh|pokemon|dragon ball|manga|lupin|inuyasha|bleach|gundam|sailor moon)\b/i;

const RE_GAMING_TECH =
  /\b(gaming|esports|ign|twitch|gameplay|gamer|arcade|minecraft|roblox|g4|vENN|tech tv|cnet|gadget|cyber|e-?sports|video game)\b/i;

const RE_FAITH_WELLNESS =
  /\b(faith|gospel|tbn|ewtn|christian|inspirational|church|bible|worship|meditation|zen|mindful|relax|ambient tv|fireplace|aquarium|calm tv)\b/i;

const RE_MUSIC =
  /\b(music|mtv|vh1|vevo|stingray|qello|concert|radio|fm|hits|rock|jazz|classical|hip-?hop|rap|r&b|country music|reggae|edm|lofi|chillout|karaoke|clubbing|trace urban|mezzo|cmt)\b/i;

const RE_KIDS =
  /\b(kid|kids|children|cartoon|junior|nick|nickelodeon|disney|pbs kids|toon|baby|cocomelon|teletubbies|sesame|boomerang|cbeebies|cbbc|treehouse|family jr|animation|teen nick|icarly)\b/i;

const RE_SPORTS =
  /\b(sport|sports|espn|nfl|nba|mlb|nhl|soccer|football|fifa|uefa|premier league|la liga|champions league|tennis|golf|pga|racing|f1|formula 1|nascar|motogp|motor|ufc|mma|boxing|fight|wrestling|wwe|tna|aew|cricket|rugby|tsn|sportsnet|dazn|bein|fox sports|cbs sports|billiards|surf|poker|outdoor|hunting|fishing)\b/i;

const RE_NEWS =
  /\b(news|cnn|msnbc|fox news|euronews|sky news|france 24|dw |nhk world|al jazeera|cbc news|ctv news|global news|abc news|cbs news|nbc news|bloomberg|cnbc|cheddar|finance|business|market|weather|accuweather|meteo|politics|c-?span|cpac|parliament|rt |cgtn|wion)\b/i;

const RE_CRIME_MYSTERY =
  /\b(true crime|forensic|cold case|court tv|judge judy|judge |unsolved|investigation|crime 360|law & crime|cops|first 48|murder|homicide|detective files|dateline|48 hours|crime time|justice central)\b/i;

const RE_REALITY_GAME =
  /\b(reality|game show|feud|jeopardy|wheel of fortune|price is right|deal or no deal|hell'?s kitchen|survivor|bachelor|pawn|storage|auction|american idol|got talent|wipeout|fear factor|ninja warrior|masterchef|top chef|bar rescue|kitchen nightmares|shark tank|dragons'? den|antiques roadshow)\b/i;

const RE_COMEDY =
  /\b(stand-?up|comedy central|just for laughs|dry bar|failarmy|improv|funny or die|rifftrax|mst3k|tosh|kevin hart|lol network|comedy dynamics|pet collective|afv|funny videos|laugh out loud|slightly off)\b/i;

const RE_DOC =
  /\b(doc|documentary|documentaries|nature|wildlife|science|space|nasa|history|discovery|nat geo|national geographic|earth|smithsonian|biography|travel|expedition|ocean|planet|curiosity|nova|paranormal|ufo|alien files|ghost hunters|ancient)\b/i;

const RE_MOVIES =
  /\b(movie|movies|cinema|film|films|cine|flicks|box office|hallmark|blockbuster|indie film|horror|thriller|sci-?fi movies|western|classic movies|action movies|romance|rom-?com|hbo|showtime|starz|mgm|paramount movie|miramax|shout!? factory|gravitas|tcm|filmrise|cinedigm|mubi|rakuten)\b/i;

const RE_SERIES_247 =
  /\b(24\/7|24x7|series|sitcom|drama tv|classic tv|retro tv|binge|marathon|episodes|soap|telenovela|csi|ncis|star trek|doctor who|baywatch|degrassi|midsomer|stargate|supernatural|three'?s company|love boat|beverly hills|heartland|macgyver|matlock|perry mason|bonanza)\b/i;

const RE_LIFESTYLE =
  /\b(food|cooking|kitchen|chef|tasty|culinary|bake|home|hgtv|diy|design|garden|real estate|property|fashion|style|beauty|fitness|yoga|wellness|automotive|car |cars|motor trend|top gear|pets|dogs|cats|pop culture|celebrity|entertainment|talk show|late night|lifestyle|people are awesome)\b/i;

const RE_BROADCAST =
  /\b(abc|cbs|nbc|fox|pbs|cw|cbc|ctv|global|citytv|local|broadcast|public tv|hdhomerun|ota|antenna|channel \d+)\b/i;

function classifySportsSub(hay: string): string {
  if (/\b(nfl|american football|gridiron|super bowl|ncaa football|cfl)\b/i.test(hay)) {
    return 'American Football & NFL';
  }
  if (/\b(soccer|football|fifa|uefa|premier|la liga|bundesliga|serie a|mls|champions|bein|gol)\b/i.test(hay)) {
    return 'Football & Soccer';
  }
  if (/\b(nba|basketball|ncaa basketball|wnba|hoops)\b/i.test(hay)) return 'Basketball & NBA';
  if (/\b(mlb|baseball|softball)\b/i.test(hay)) return 'Baseball & MLB';
  if (/\b(nhl|hockey|ahl)\b/i.test(hay)) return 'Hockey & NHL';
  if (/\b(wwe|wrestling|tna|aew|lucha|impact wrestling)\b/i.test(hay)) return 'Wrestling';
  if (/\b(ufc|mma|boxing|fight|bellator|pfl|kickbox|karate|glory|combat)\b/i.test(hay)) {
    return 'Combat, MMA & Boxing';
  }
  if (/\b(f1|formula|nascar|motor|racing|rally|drift|motogp|indycar|auto|speed)\b/i.test(hay)) {
    return 'Motorsports & F1';
  }
  if (/\b(golf|pga|tennis|atp|wta)\b/i.test(hay)) return 'Golf & Tennis';
  if (/\b(cricket|rugby|ipl|ashes)\b/i.test(hay)) return 'Cricket & Rugby';
  if (/\b(surf|ski|snowboard|outdoor|fishing|hunting|cycling|billiards|poker|extreme|x games|red bull)\b/i.test(hay)) {
    return 'Extreme & Outdoor';
  }
  return 'General Sports';
}

function classifyMoviesSub(hay: string): string {
  if (/\b(horror|terror|fright|zombie|slasher|monster|scary|chiller|scream)\b/i.test(hay)) {
    return 'Horror';
  }
  if (/\b(sci-?fi|fantasy|space|alien|cyber|superhero|futuristic)\b/i.test(hay)) {
    return 'Sci-Fi & Fantasy';
  }
  if (/\b(thriller|suspense|spy|espionage|noir|heist)\b/i.test(hay)) {
    return 'Thriller & Suspense';
  }
  if (/\b(action|martial|kung fu|combat|blockbuster)\b/i.test(hay)) return 'Action';
  if (/\b(romance|rom-?com|love|hallmark|lifetime|wedding)\b/i.test(hay)) {
    return 'Romance & Rom-Com';
  }
  if (/\b(comedy|funny|laugh|humor)\b/i.test(hay)) return 'Comedy';
  if (/\b(crime|mystery|detective|gangster|mafia)\b/i.test(hay)) return 'Crime & Mystery';
  if (/\b(western|cowboy|frontier|outlaw)\b/i.test(hay)) return 'Western';
  if (/\b(war|military|battle|history|historical)\b/i.test(hay)) return 'War & History';
  if (/\b(family|adventure|holiday|christmas|kids movie)\b/i.test(hay)) {
    return 'Adventure & Family';
  }
  if (/\b(classic|retro|vintage|golden age|50s|60s|70s|80s|90s|tcm)\b/i.test(hay)) {
    return 'Classics & Retro';
  }
  if (/\b(indie|world|foreign|festival|arthouse|criterion|sundance|mubi)\b/i.test(hay)) {
    return 'Indie & Foreign';
  }
  if (/\b(drama|prestige|award|oscar|cinema|film)\b/i.test(hay)) return 'Drama & Prestige';
  return 'General Movies';
}

function classifySeriesSub(hay: string): string {
  if (/\b(sitcom|comedy|laugh|funny)\b/i.test(hay)) return 'Sitcoms & Comedy';
  if (/\b(crime|csi|ncis|detective|law|court|police|forensic|midsomer|matlock|perry mason)\b/i.test(hay)) {
    return 'Crime & Detective';
  }
  if (/\b(sci-?fi|star trek|doctor who|fantasy|stargate|supernatural)\b/i.test(hay)) {
    return 'Sci-Fi & Fantasy';
  }
  if (/\b(action|adventure|macgyver|baywatch|hero)\b/i.test(hay)) return 'Action & Adventure';
  if (/\b(soap|telenovela|novela|days of our lives|young and the restless)\b/i.test(hay)) {
    return 'Soap & Telenovela';
  }
  if (/\b(classic|retro|vintage|oldies|throwback|70s|80s|90s|bonanza|love boat)\b/i.test(hay)) {
    return 'Classic TV & Retro';
  }
  if (/\b(drama|heartland|degrassi|beverly hills)\b/i.test(hay)) return 'Drama Series';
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
  if (/\b(tech|science news|wired|silicon|ai news)\b/i.test(hay)) return 'Tech & Science News';
  if (/\b(cbc|ctv|global news|abc news|cbs news|nbc news|fox news|cnn|msnbc|usa|canada|local news)\b/i.test(hay)) {
    return 'North America News';
  }
  return 'Global News';
}

function classifyComedySub(hay: string): string {
  if (/\b(stand-?up|improv|dry bar|just for laughs|kevin hart|lol network)\b/i.test(hay)) {
    return 'Stand-Up & Improv';
  }
  if (/\b(late night|talk|conan|tonight show|snl|daily show)\b/i.test(hay)) {
    return 'Late Night & Talk';
  }
  if (/\b(failarmy|viral|prank|afv|funny videos|pet collective|tosh)\b/i.test(hay)) {
    return 'Viral & Pranks';
  }
  return 'Sitcoms & Sketch';
}

function classifyCrimeSub(hay: string): string {
  if (/\b(court|judge|trial|legal|justice central|law & crime)\b/i.test(hay)) {
    return 'Court & Legal';
  }
  if (/\b(forensic|cold case|unsolved|autopsy|homicide)\b/i.test(hay)) {
    return 'Forensics & Cold Cases';
  }
  if (/\b(detective|investigation|cops|police|first 48)\b/i.test(hay)) {
    return 'Detective & Investigation';
  }
  return 'True Crime';
}

function classifyRealitySub(hay: string): string {
  if (/\b(game show|feud|jeopardy|wheel|price is right|deal or no deal|trivia|quiz)\b/i.test(hay)) {
    return 'Game Shows & Trivia';
  }
  if (/\b(bachelor|dating|love island|real housewives|kardashian|drama)\b/i.test(hay)) {
    return 'Dating & Drama';
  }
  if (/\b(pawn|storage|auction|survivor|antiques|gold rush|ice road|alaska)\b/i.test(hay)) {
    return 'Survival & Auction';
  }
  return 'Competition & Talent';
}

function classifyKidsSub(hay: string): string {
  if (/\b(baby|preschool|toddler|cocomelon|sesame|pbs kids|cbeebies|learning|educational|teletubbies|treehouse)\b/i.test(hay)) {
    return 'Preschool & Learning';
  }
  if (/\b(teen|icarly|zoey|live-?action|tween|disney channel)\b/i.test(hay)) {
    return 'Teen & Live-Action';
  }
  if (/\b(cartoon|toon|nick|boomerang|animation|looney|sponge|garfield)\b/i.test(hay)) {
    return 'Cartoons & Toons';
  }
  return 'Family & Youth';
}

function classifyAnimeSub(hay: string): string {
  if (/\b(naruto|one piece|dragon ball|bleach|shonen|action|yu-?gi-?oh|pokemon)\b/i.test(hay)) {
    return 'Action & Shonen';
  }
  if (/\b(retro|classic|lupin|inuyasha|gundam|sailor moon|80s|90s)\b/i.test(hay)) {
    return 'Classic & Retro Anime';
  }
  if (/\b(fantasy|sci-?fi|isekai|mecha|magic)\b/i.test(hay)) {
    return 'Fantasy & Sci-Fi Anime';
  }
  return '24/7 Anime Channels';
}

function classifyDocSub(hay: string): string {
  if (/\b(nature|wildlife|animal|ocean|earth|planet|national geographic|nat geo|love nature)\b/i.test(hay)) {
    return 'Nature & Wildlife';
  }
  if (/\b(science|space|nasa|tech|physics|cosmos|nova|curiosity|discovery)\b/i.test(hay)) {
    return 'Science & Space';
  }
  if (/\b(paranormal|ufo|alien|ghost|supernatural|unexplained|bigfoot|haunted)\b/i.test(hay)) {
    return 'Paranormal & Unexplained';
  }
  if (/\b(history|war|ancient|smithsonian|military|timeline|heritage)\b/i.test(hay)) {
    return 'History & War';
  }
  if (/\b(biography|bio|culture|art|people|icons)\b/i.test(hay)) {
    return 'Biography & Culture';
  }
  return 'Travel & Adventure';
}

function classifyLifestyleSub(hay: string): string {
  if (/\b(food|cooking|kitchen|chef|tasty|culinary|bake|bon app|gordon)\b/i.test(hay)) {
    return 'Food & Cooking';
  }
  if (/\b(home|hgtv|diy|design|garden|real estate|property|tiny house|renovat)\b/i.test(hay)) {
    return 'Home, DIY & Garden';
  }
  if (/\b(fashion|style|beauty|runway|glamour|makeup)\b/i.test(hay)) {
    return 'Fashion & Beauty';
  }
  if (/\b(fitness|yoga|workout|health|wellness|gym)\b/i.test(hay)) {
    return 'Health & Fitness';
  }
  if (/\b(auto|car |cars|motor trend|top gear|garage|trucks|motorcycle)\b/i.test(hay)) {
    return 'Automotive & Motors';
  }
  if (/\b(pet|pets|dog|dogs|cat|cats|vet)\b/i.test(hay)) {
    return 'Pets & Animals';
  }
  return 'Pop Culture & Talk';
}

function classifyGamingTechSub(hay: string): string {
  if (/\b(esports|e-?sports|pro gaming|tournament|league)\b/i.test(hay)) {
    return 'Esports & Pro Gaming';
  }
  if (/\b(retro|arcade|classic game|nintendo|sega)\b/i.test(hay)) {
    return 'Retro & Arcade';
  }
  if (/\b(tech|cnet|gadget|hardware|cyber|review)\b/i.test(hay)) {
    return 'Tech & Gadgets';
  }
  return 'Streaming & Let’s Play';
}

function classifyMusicSub(hay: string): string {
  if (/\b(rock|indie|metal|punk|alternative|classic rock)\b/i.test(hay)) return 'Rock & Alternative';
  if (/\b(hip-?hop|rap|r&b|urban|soul|reggae|afrobeat)\b/i.test(hay)) return 'Hip-Hop & R&B';
  if (/\b(country|folk|americana|cmt|bluegrass)\b/i.test(hay)) return 'Country & Folk';
  if (/\b(edm|electronic|dance|clubbing|house|techno|trance|party)\b/i.test(hay)) {
    return 'Electronic & Dance';
  }
  if (/\b(latin|salsa|reggaeton|k-?pop|world music|bollywood music)\b/i.test(hay)) {
    return 'Latin & World Music';
  }
  if (/\b(classical|jazz|chill|lofi|ambient|acoustic|opera|mezzo|piano)\b/i.test(hay)) {
    return 'Classical, Jazz & Chill';
  }
  if (/\b(pop|hits|top 40|chart|80s|90s|2000s)\b/i.test(hay)) return 'Pop & Top 40';
  return 'Music Videos & Radio';
}

function classifyFaithSub(hay: string): string {
  if (/\b(meditation|zen|mindful|relax|ambient|fireplace|aquarium|calm)\b/i.test(hay)) {
    return 'Mindfulness & Relax';
  }
  if (/\b(education|university|school|community|lecture)\b/i.test(hay)) {
    return 'Education & Community';
  }
  return 'Faith & Inspirational';
}

function classifyInternationalSub(hay: string): string {
  if (RE_INTL_SPANISH.test(hay)) return 'Spanish & Latino';
  if (RE_INTL_ARABIC.test(hay)) return 'Arabic & Middle East';
  if (RE_INTL_FRENCH_CA.test(hay)) return 'Canadian & French';
  if (RE_INTL_SOUTH_ASIAN.test(hay)) return 'South Asian & Bollywood';
  if (RE_INTL_EAST_ASIAN.test(hay)) return 'East Asian';
  if (RE_INTL_UK_EU.test(hay)) return 'UK & European';
  return 'Global World TV';
}

export function mainCategoryToLegacy(main: MainCategory): ChannelCategory {
  switch (main) {
    case 'News & Business':
      return 'News';
    case 'Sports':
      return 'Sports';
    case 'Kids & Animation':
    case 'Anime':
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
 * 2-Tier Category & Genre Engine.
 * Normalizes M3U/Xtream/Stalker group titles into 16 popular Main Categories
 * and rich Sub-Categories while retaining backwards-compatible legacy categories.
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

  // Explicit language packs route to International first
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
    if (RE_ANIME.test(hay)) {
      return {
        mainCategory: 'Anime',
        subCategory: classifyAnimeSub(fullHay),
        legacyCategory: 'Kids',
      };
    }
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

  // Primary semantic match order across all 16 popular genres
  if (RE_SPORTS.test(hay)) {
    return {
      mainCategory: 'Sports',
      subCategory: classifySportsSub(fullHay),
      legacyCategory: 'Sports',
    };
  }

  if (RE_ANIME.test(hay)) {
    return {
      mainCategory: 'Anime',
      subCategory: classifyAnimeSub(fullHay),
      legacyCategory: 'Kids',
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

  if (RE_GAMING_TECH.test(hay)) {
    return {
      mainCategory: 'Gaming & Tech',
      subCategory: classifyGamingTechSub(fullHay),
      legacyCategory: 'Entertainment',
    };
  }

  if (RE_CRIME_MYSTERY.test(hay)) {
    return {
      mainCategory: 'Crime & Mystery',
      subCategory: classifyCrimeSub(fullHay),
      legacyCategory: 'Documentaries',
    };
  }

  if (RE_REALITY_GAME.test(hay)) {
    return {
      mainCategory: 'Reality & Game Shows',
      subCategory: classifyRealitySub(fullHay),
      legacyCategory: 'Entertainment',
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

  if (RE_COMEDY.test(hay)) {
    return {
      mainCategory: 'Comedy',
      subCategory: classifyComedySub(fullHay),
      legacyCategory: 'Entertainment',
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

  if (RE_FAITH_WELLNESS.test(hay)) {
    return {
      mainCategory: 'Faith & Wellness',
      subCategory: classifyFaithSub(fullHay),
      legacyCategory: 'Entertainment',
    };
  }

  if (
    RE_INTL_SPANISH.test(hay) ||
    RE_INTL_ARABIC.test(hay) ||
    RE_INTL_FRENCH_CA.test(hay) ||
    RE_INTL_SOUTH_ASIAN.test(hay) ||
    RE_INTL_EAST_ASIAN.test(hay) ||
    sourceId === 'iptv-org-uk'
  ) {
    return {
      mainCategory: 'International',
      subCategory: classifyInternationalSub(fullHay),
      legacyCategory: 'Entertainment',
    };
  }

  // Fallback into Live TV with clean sub-category
  const isFast = /pluto|plex|samsung|roku|tubi/i.test(source);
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
