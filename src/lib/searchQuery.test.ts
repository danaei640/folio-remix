import { describe, it, expect } from 'vitest';
import {
  parseLogicalSearchQuery,
  serializeSearchClauses,
  splitFluentInlineSearch,
  evaluateParsedQueryOnCorpus,
  normalizeSearchString,
  buildFts5MatchExpression,
} from './searchQuery';

describe('searchQuery parsing & evaluation', () => {
  it('normalizes Persian and Arabic letters properly', () => {
    expect(normalizeSearchString('كتاب تاريخي')).toBe('کتاب تاریخی');
    expect(normalizeSearchString('واژه‌نامه\u200Cفارسی')).toBe('واژه نامه فارسی');
  });

  it('parses single words as positive terms', () => {
    const q = parseLogicalSearchQuery('معماری');
    expect(q.clauses).toHaveLength(1);
    expect(q.clauses[0].text).toBe('معماری');
    expect(q.clauses[0].negated).toBe(false);
    expect(q.positiveTerms).toEqual(['معماری']);
  });

  it('parses exact quotes in Persian «...» and English "..."', () => {
    const q1 = parseLogicalSearchQuery('«معماری سنتی»');
    expect(q1.clauses).toHaveLength(1);
    expect(q1.clauses[0].text).toBe('معماری سنتی');
    expect(q1.clauses[0].isExact).toBe(true);

    const q2 = parseLogicalSearchQuery('"هنر اسلامی"');
    expect(q2.clauses).toHaveLength(1);
    expect(q2.clauses[0].text).toBe('هنر اسلامی');
    expect(q2.clauses[0].isExact).toBe(true);
  });

  it('parses logical operators (AND, OR, NOT, و, یا, بدون)', () => {
    const q = parseLogicalSearchQuery('معماری و کویر یا آب بدون مدرن');
    expect(q.clauses.map((c) => ({ text: c.text, join: c.joinWithPrev, neg: c.negated }))).toEqual([
      { text: 'معماری', join: 'AND', neg: false },
      { text: 'کویر', join: 'AND', neg: false },
      { text: 'آب', join: 'OR', neg: false },
      { text: 'مدرن', join: 'AND', neg: true },
    ]);
  });

  it('evaluates boolean query against corpus text', () => {
    const q1 = parseLogicalSearchQuery('معماری و کویر');
    expect(evaluateParsedQueryOnCorpus(q1, 'این متن درباره معماری کهن در دل کویر است')).toBe(true);
    expect(evaluateParsedQueryOnCorpus(q1, 'این متن درباره معماری جنگل است')).toBe(false);

    const q2 = parseLogicalSearchQuery('معماری یا دریا');
    expect(evaluateParsedQueryOnCorpus(q2, 'متن درباره دریا')).toBe(true);
    expect(evaluateParsedQueryOnCorpus(q2, 'متن درباره کوهستان')).toBe(false);

    const q3 = parseLogicalSearchQuery('معماری بدون کویر');
    expect(evaluateParsedQueryOnCorpus(q3, 'معماری شهری مدرن')).toBe(true);
    expect(evaluateParsedQueryOnCorpus(q3, 'معماری کویر')).toBe(false);
  });

  it('builds valid SQLite FTS5 MATCH expressions', () => {
    const q1 = parseLogicalSearchQuery('معماری');
    expect(buildFts5MatchExpression(q1)).toBe('"معماری"');

    const q2 = parseLogicalSearchQuery('«معماری کویر»');
    expect(buildFts5MatchExpression(q2)).toBe('"معماری کویر"');

    const q3 = parseLogicalSearchQuery('معماری و یزد بدون سفال');
    expect(buildFts5MatchExpression(q3)).toBe('"معماری" AND "یزد" NOT "سفال"');
  });

  it('round-trips clauses with serializeSearchClauses', () => {
    const q = parseLogicalSearchQuery('معماری و «کویر مرکزی»');
    const serialized = serializeSearchClauses(q.clauses);
    expect(serialized).toContain('معماری');
    expect(serialized).toContain('«کویر مرکزی»');
  });
});
