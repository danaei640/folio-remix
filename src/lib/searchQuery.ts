import type { PostRecord } from '../types/folio';

export interface ContentMatchSnippet {
  sourceLabel: string;
  excerptBefore: string;
  matchedText: string;
  excerptAfter: string;
}

export type LogicalOperatorType = 'AND' | 'OR';

export interface ParsedSearchClause {
  id: string;
  text: string;
  isExact: boolean;
  negated: boolean;
  joinWithPrev: LogicalOperatorType;
  hasExplicitJoin?: boolean;
  hasLeadingNot?: boolean;
}

export interface ParsedHeroSearchQuery {
  raw: string;
  clauses: ParsedSearchClause[];
  positiveTerms: string[];
}

export interface SearchResults {
  matchedTags: { name: string; count: number; posts: { id: string; title: string }[] }[];
  matchedTypes: { name: string; count: number; posts: { id: string; title: string }[] }[];
  matchedTitlePosts: {
    post: PostRecord;
    inTitle: boolean;
    inSubtitle: boolean;
    inSubSubtitle: boolean;
  }[];
  matchedContentPosts: {
    post: PostRecord;
    snippets: ContentMatchSnippet[];
  }[];
  totalCount: number;
}

export function normalizeSearchString(input: string): string {
  if (!input) return '';
  return input
    .toLowerCase()
    .replace(/[\u200B-\u200D\uFEFF]/g, ' ')
    .replace(/\u064A/g, '\u06CC')
    .replace(/\u0643/g, '\u06A9')
    .replace(/\s+/g, ' ')
    .trim();
}

interface RawSearchToken {
  text: string;
  isExact: boolean;
  isOperator: boolean;
  opType?: LogicalOperatorType | 'NOT';
  explicitNegated: boolean;
}

export function tokenizeHeroSearchQuery(input: string): RawSearchToken[] {
  const tokens: RawSearchToken[] = [];
  let i = 0;
  const n = input.length;

  while (i < n) {
    while (i < n && /\s/.test(input[i])) {
      i++;
    }
    if (i >= n) break;

    // Check for explicit Persian/English NOT prefix attached to next token (e.g. بدون, NOT)
    const rest = input.slice(i);
    const notWordMatch = rest.match(/^(?:بدون|NOT)(?:\s+|$)/i);
    if (notWordMatch) {
      tokens.push({
        text: notWordMatch[0].trim(),
        isExact: false,
        isOperator: true,
        opType: 'NOT',
        explicitNegated: false,
      });
      i += notWordMatch[0].length;
      continue;
    }

    if (input[i] === '-' || input[i] === '!') {
      if (i + 1 < n && !/\s/.test(input[i + 1])) {
        // Negation prefix attached to next term (e.g. -کتاب or -«روز و شب»)
        i++;
        if (input[i] === '«' || input[i] === '"' || input[i] === '“') {
          const char = input[i];
          const closeChar = char === '«' ? '»' : char === '“' ? '”' : '"';
          i++;
          const startQuote = i;
          while (i < n && input[i] !== closeChar) {
            i++;
          }
          const quoteText = input.slice(startQuote, i).trim();
          if (i < n && input[i] === closeChar) {
            i++;
          }
          if (quoteText) {
            tokens.push({
              text: quoteText,
              isExact: true,
              isOperator: false,
              explicitNegated: true,
            });
          }
          continue;
        } else {
          const wordStart = i;
          while (
            i < n &&
            !/\s/.test(input[i]) &&
            input[i] !== '«' &&
            input[i] !== '"' &&
            input[i] !== '“'
          ) {
            i++;
          }
          const word = input.slice(wordStart, i).trim();
          if (word) {
            tokens.push({
              text: word,
              isExact: false,
              isOperator: false,
              explicitNegated: true,
            });
          }
          continue;
        }
      } else {
        tokens.push({
          text: input[i],
          isExact: false,
          isOperator: true,
          opType: 'NOT',
          explicitNegated: false,
        });
        i++;
        continue;
      }
    }

    if (i >= n) break;

    // Exact quotation: «...» or "..." or “...”
    const char = input[i];
    if (char === '«' || char === '"' || char === '“') {
      const closeChar = char === '«' ? '»' : char === '“' ? '”' : '"';
      i++; // consume opening quote
      const startQuote = i;
      while (i < n && input[i] !== closeChar) {
        i++;
      }
      const quoteText = input.slice(startQuote, i).trim();
      if (i < n && input[i] === closeChar) {
        i++; // consume closing quote
      }
      if (quoteText) {
        tokens.push({
          text: quoteText,
          isExact: true,
          isOperator: false,
          explicitNegated: false,
        });
      }
      continue;
    }

    // Normal word / operand scanning until next space or opening quote
    const wordStart = i;
    while (
      i < n &&
      !/\s/.test(input[i]) &&
      input[i] !== '«' &&
      input[i] !== '"' &&
      input[i] !== '“'
    ) {
      i++;
    }
    const word = input.slice(wordStart, i).trim();
    if (!word) continue;

    const upper = word.toUpperCase();
    if (upper === 'OR' || word === '||' || word === '|' || word === '\u06CC\u0627') {
      tokens.push({
        text: word,
        isExact: false,
        isOperator: true,
        opType: 'OR',
        explicitNegated: false,
      });
      continue;
    }
    if (upper === 'AND' || word === '&&' || word === '&' || word === '\u0648') {
      tokens.push({
        text: word,
        isExact: false,
        isOperator: true,
        opType: 'AND',
        explicitNegated: false,
      });
      continue;
    }
    if (upper === 'NOT' || word === '\u0628\u062F\u0648\u0646' || word === '!') {
      tokens.push({
        text: word,
        isExact: false,
        isOperator: true,
        opType: 'NOT',
        explicitNegated: false,
      });
      continue;
    }

    tokens.push({
      text: word,
      isExact: false,
      isOperator: false,
      explicitNegated: false,
    });
  }

  return tokens;
}

export function parseLogicalSearchQuery(rawQuery: string): ParsedHeroSearchQuery {
  const cleaned = rawQuery.trim();
  if (!cleaned) {
    return { raw: '', clauses: [], positiveTerms: [] };
  }

  const rawTokens = tokenizeHeroSearchQuery(cleaned);
  const clauses: ParsedSearchClause[] = [];
  let currentExplicitJoin: LogicalOperatorType | null = null;
  let currentNegated = false;
  let currentPhraseWords: string[] = [];
  let phraseJoin: LogicalOperatorType = 'AND';
  let phraseHasExplicitJoin = false;
  let phraseNegated = false;
  let phraseHasLeadingNot = false;

  const flushCurrentPhrase = () => {
    if (currentPhraseWords.length > 0) {
      const merged = currentPhraseWords.join(' ').trim();
      if (merged) {
        clauses.push({
          id: `clause-${clauses.length}-${merged}`,
          text: merged,
          isExact: false,
          negated: phraseNegated,
          joinWithPrev: phraseJoin,
          hasExplicitJoin: phraseHasExplicitJoin,
          hasLeadingNot: phraseHasLeadingNot,
        });
      }
      currentPhraseWords = [];
      phraseJoin = 'AND';
      phraseHasExplicitJoin = false;
      phraseNegated = false;
      phraseHasLeadingNot = false;
    }
  };

  for (const tok of rawTokens) {
    if (tok.isOperator) {
      flushCurrentPhrase();
      if (tok.opType === 'OR') {
        currentExplicitJoin = 'OR';
      } else if (tok.opType === 'AND') {
        currentExplicitJoin = 'AND';
      } else if (tok.opType === 'NOT') {
        currentNegated = true;
      }
      continue;
    }

    const isNegated = tok.explicitNegated || currentNegated;

    if (tok.isExact) {
      flushCurrentPhrase();
      clauses.push({
        id: `clause-${clauses.length}-${tok.text}`,
        text: tok.text,
        isExact: true,
        negated: isNegated,
        joinWithPrev: currentExplicitJoin || 'AND',
        hasExplicitJoin: Boolean(currentExplicitJoin),
        hasLeadingNot: isNegated,
      });
      currentExplicitJoin = null;
      currentNegated = false;
    } else {
      if (currentPhraseWords.length === 0) {
        phraseJoin = currentExplicitJoin || 'AND';
        phraseHasExplicitJoin = Boolean(currentExplicitJoin);
        phraseNegated = isNegated;
        phraseHasLeadingNot = isNegated;
        currentExplicitJoin = null;
        currentNegated = false;
      }
      currentPhraseWords.push(tok.text);
    }
  }

  flushCurrentPhrase();

  const positiveTerms = clauses
    .filter((c) => !c.negated && c.text.length > 0)
    .map((c) => c.text);

  return {
    raw: cleaned,
    clauses,
    positiveTerms,
  };
}

export function serializeSearchClauses(clauses: ParsedSearchClause[]): string {
  return clauses
    .map((c) => {
      const joinPrefix = c.hasExplicitJoin
        ? c.joinWithPrev === 'OR'
          ? '\u06CC\u0627 '
          : '\u0648 '
        : '';
      const negPrefix = c.hasLeadingNot || c.negated ? '\u0628\u062F\u0648\u0646 ' : '';
      const body = c.isExact ? `«${c.text}»` : c.text;
      return `${joinPrefix}${negPrefix}${body}`.trim();
    })
    .join(' ');
}

export interface InlineFluentSearchSplit {
  committedText: string;
  draftInput: string;
  committedClauses: ParsedSearchClause[];
  trailingJoinOp: LogicalOperatorType | null;
  trailingNegation: boolean;
}

export function splitFluentInlineSearch(raw: string): InlineFluentSearchSplit {
  if (!raw) {
    return {
      committedText: '',
      draftInput: '',
      committedClauses: [],
      trailingJoinOp: null,
      trailingNegation: false,
    };
  }

  let inQuote: '«' | '"' | '“' | null = null;
  let splitIndex = 0;
  let i = 0;
  const n = raw.length;

  while (i < n) {
    const ch = raw[i];
    if (inQuote) {
      const closeCh = inQuote === '«' ? '»' : inQuote === '“' ? '”' : '"';
      if (ch === closeCh) {
        inQuote = null;
        i++;
        if (i < n && /\s/.test(raw[i])) {
          while (i < n && /\s/.test(raw[i])) i++;
          splitIndex = i;
        } else if (i === n) {
          splitIndex = n;
        }
        continue;
      }
      i++;
      continue;
    }

    if (ch === '«' || ch === '"' || ch === '“') {
      inQuote = ch;
      i++;
      continue;
    }

    const rest = raw.slice(i);
    const opMatch = rest.match(/^(?:(^|\s+)(و|یا|بدون|AND|OR|NOT|\|\||&&)(\s+)|(^|\s+)([-!]))/i);
    if (opMatch) {
      splitIndex = i + opMatch[0].length;
      i += opMatch[0].length;
      continue;
    }

    i++;
  }

  const committedText = raw.slice(0, splitIndex);
  const draftInput = raw.slice(splitIndex);
  const parsedCommitted = parseLogicalSearchQuery(committedText);

  const trimmedCommitted = committedText.trimEnd();
  let trailingJoinOp: LogicalOperatorType | null = null;
  let trailingNegation = false;

  if (/(?:^|\s)(?:\u06CC\u0627|OR|\|\|)$/i.test(trimmedCommitted)) {
    trailingJoinOp = 'OR';
  } else if (/(?:^|\s)(?:\u0648|AND|&&)$/i.test(trimmedCommitted)) {
    trailingJoinOp = 'AND';
  }
  if (/(?:^|\s)(?:\u0628\u062F\u0648\u0646|NOT)$/i.test(trimmedCommitted)) {
    trailingNegation = true;
  }

  return {
    committedText,
    draftInput,
    committedClauses: parsedCommitted.clauses,
    trailingJoinOp,
    trailingNegation,
  };
}

export function evaluateClauseOnCorpus(clause: ParsedSearchClause, normalizedCorpus: string): boolean {
  const target = normalizeSearchString(clause.text);
  if (!target) return true;
  let contains: boolean;
  if (clause.isExact) {
    contains = normalizedCorpus.includes(target);
  } else {
    const words = target.split(/\s+/).filter(Boolean);
    contains =
      words.length > 1
        ? words.every((w) => normalizedCorpus.includes(w))
        : normalizedCorpus.includes(target);
  }
  return clause.negated ? !contains : contains;
}

export function evaluateParsedQueryOnCorpus(
  parsed: ParsedHeroSearchQuery,
  rawCorpusText: string
): boolean {
  if (parsed.clauses.length === 0) return true;
  const corpus = normalizeSearchString(rawCorpusText);

  let currentGroupResult = true;
  let groupInitialized = false;

  for (let i = 0; i < parsed.clauses.length; i++) {
    const clause = parsed.clauses[i];
    const clauseVal = evaluateClauseOnCorpus(clause, corpus);

    if (i === 0) {
      currentGroupResult = clauseVal;
      groupInitialized = true;
    } else if (clause.joinWithPrev === 'AND') {
      currentGroupResult = (groupInitialized ? currentGroupResult : true) && clauseVal;
      groupInitialized = true;
    } else {
      if (groupInitialized && currentGroupResult) {
        return true;
      }
      currentGroupResult = clauseVal;
      groupInitialized = true;
    }
  }

  return groupInitialized ? currentGroupResult : false;
}

export function buildContentSnippets(
  post: PostRecord,
  positiveTerms: string[],
  fallbackQuery: string,
  labels?: {
    sourceAbstract?: string;
    sourceHeading?: string;
    sourceQuote?: string;
    sourceCallout?: string;
    sourceBody?: string;
    sourceReferences?: string;
  }
): ContentMatchSnippet[] {
  const snippets: ContentMatchSnippet[] = [];
  const candidateTerms =
    positiveTerms.length > 0
      ? positiveTerms
      : fallbackQuery.trim()
      ? [fallbackQuery.trim()]
      : [];

  const defaultAbstractLabel = labels?.sourceAbstract || 'چکیده و معرفی';
  const defaultHeadingLabel = labels?.sourceHeading || 'عنوان بخش';
  const defaultQuoteLabel = labels?.sourceQuote || 'نقل‌قول';
  const defaultCalloutLabel = labels?.sourceCallout || 'کادر تأکیدی';
  const defaultBodyLabel = labels?.sourceBody || 'متن مقاله';
  const defaultReferencesLabel = labels?.sourceReferences || 'منابع و مآخذ';

  const sources: { label: string; text: string }[] = [
    {
      label: defaultAbstractLabel,
      text: String(post.fields?.abstract || post.fields?.description || ''),
    },
    ...(post.contentBlocks || []).map((b) => ({
      label:
        b.type === 'h1' || b.type === 'h2' || b.type === 'h3'
          ? defaultHeadingLabel
          : b.type === 'blockquote'
          ? defaultQuoteLabel
          : b.type === 'callout'
          ? b.calloutTitle || defaultCalloutLabel
          : defaultBodyLabel,
      text: [
        b.content,
        b.calloutTitle,
        ...(b.listItems?.map((li) => li.text) || []),
        ...(b.tableRows?.flatMap((r) => r) || []),
      ]
        .filter(Boolean)
        .join(' '),
    })),
  ];

  if (post.fields?.resources) {
    sources.push({
      label: defaultReferencesLabel,
      text: String(post.fields.resources),
    });
  }

  for (const src of sources) {
    if (!src.text) continue;
    const cleanText = src.text
      .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
      .replace(/\[\[([^\]]+)\]\]/g, '$1')
      .replace(/(\*\*|\*|__|~~|==|`)/g, '');

    const lowerClean = cleanText.toLowerCase();
    let matchedTerm = '';
    let idx = -1;

    for (const term of candidateTerms) {
      const foundIdx = lowerClean.indexOf(term.toLowerCase());
      if (foundIdx !== -1) {
        idx = foundIdx;
        matchedTerm = term;
        break;
      }
    }

    if (idx !== -1 && matchedTerm) {
      const start = Math.max(0, idx - 58);
      const end = Math.min(cleanText.length, idx + matchedTerm.length + 72);
      snippets.push({
        sourceLabel: src.label,
        excerptBefore: (start > 0 ? '…' : '') + cleanText.slice(start, idx),
        matchedText: cleanText.slice(idx, idx + matchedTerm.length),
        excerptAfter: cleanText.slice(idx + matchedTerm.length, end) + (end < cleanText.length ? '…' : ''),
      });
      if (snippets.length >= 3) break;
    }
  }

  return snippets;
}

/**
 * Builds an SQLite FTS5 MATCH expression from parsed clauses.
 */
export function buildFts5MatchExpression(parsed: ParsedHeroSearchQuery): string {
  if (!parsed.clauses || parsed.clauses.length === 0) return '';
  const parts: string[] = [];

  for (let i = 0; i < parsed.clauses.length; i++) {
    const c = parsed.clauses[i];
    const clean = normalizeSearchString(c.text)
      .replace(/["*^:{}]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!clean) continue;

    let term = '';
    if (c.isExact) {
      term = `"${clean}"`;
    } else {
      const words = clean.split(' ').filter(Boolean);
      term = words.length > 1 ? `(${words.map((w) => `"${w}"`).join(' AND ')})` : `"${clean}"`;
    }

    if (i === 0) {
      parts.push(c.negated ? `* NOT ${term}` : term);
    } else {
      const op = c.joinWithPrev === 'OR' ? 'OR' : 'AND';
      if (c.negated) {
        parts.push(`NOT ${term}`);
      } else {
        parts.push(`${op} ${term}`);
      }
    }
  }

  return parts.join(' ');
}
