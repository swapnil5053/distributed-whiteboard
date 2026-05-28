import { RaftLog } from '../RaftLog';

describe('RaftLog', () => {
  let log: RaftLog<string>;

  beforeEach(() => {
    log = new RaftLog<string>();
  });

  describe('initial state', () => {
    it('starts empty', () => {
      expect(log.length).toBe(0);
      expect(log.lastIndex).toBe(-1);
      expect(log.lastTerm).toBe(0);
    });
  });

  describe('append', () => {
    it('appends an entry and returns it', () => {
      const entry = log.append(1, 'data-a');
      expect(entry.index).toBe(0);
      expect(entry.term).toBe(1);
      expect(entry.data).toBe('data-a');
    });

    it('increments index on each append', () => {
      log.append(1, 'a');
      const second = log.append(1, 'b');
      expect(second.index).toBe(1);
      expect(log.length).toBe(2);
      expect(log.lastIndex).toBe(1);
    });

    it('tracks lastTerm correctly', () => {
      log.append(1, 'a');
      log.append(2, 'b');
      expect(log.lastTerm).toBe(2);
    });
  });

  describe('reconcile', () => {
    it('appends entries when log is empty and prevLogIndex is -1', () => {
      const entries = [{ term: 1, index: 0, data: 'x' }];
      const ok = log.reconcile(-1, 0, entries);
      expect(ok).toBe(true);
      expect(log.length).toBe(1);
    });

    it('rejects when prevLogIndex entry does not exist', () => {
      const ok = log.reconcile(5, 1, []);
      expect(ok).toBe(false);
    });

    it('rejects when prevLogTerm does not match', () => {
      log.append(1, 'a');
      const ok = log.reconcile(0, 99, []);
      expect(ok).toBe(false);
    });

    it('truncates conflicting entries', () => {
      log.append(1, 'a');
      log.append(1, 'b');
      log.append(1, 'c');

      // Leader sends a conflicting entry at index 1 with term 2
      const ok = log.reconcile(0, 1, [{ term: 2, index: 1, data: 'b-new' }]);
      expect(ok).toBe(true);
      expect(log.length).toBe(2);
      expect(log.getEntry(1)?.term).toBe(2);
      expect(log.getEntry(1)?.data).toBe('b-new');
    });
  });

  describe('isAtLeastAsUpToDate', () => {
    it('returns true when candidate has higher term', () => {
      log.append(1, 'a');
      expect(log.isAtLeastAsUpToDate(0, 2)).toBe(true);
    });

    it('returns false when candidate has lower term', () => {
      log.append(2, 'a');
      expect(log.isAtLeastAsUpToDate(0, 1)).toBe(false);
    });

    it('uses index as tiebreaker when terms are equal', () => {
      log.append(1, 'a');
      log.append(1, 'b');
      expect(log.isAtLeastAsUpToDate(1, 1)).toBe(true);
      expect(log.isAtLeastAsUpToDate(0, 1)).toBe(false);
    });
  });
});
