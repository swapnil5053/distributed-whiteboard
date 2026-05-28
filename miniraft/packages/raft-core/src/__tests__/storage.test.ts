import { FileRaftStorage } from '../storage/FileRaftStorage';
import fs from 'fs/promises';
import path from 'path';
import os from 'os';

describe('FileRaftStorage', () => {
  let logPath: string;
  let metaPath: string;

  beforeEach(async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'raft-test-'));
    logPath = path.join(tmpDir, 'raft.log');
    metaPath = path.join(tmpDir, 'raft.meta.json');
  });

  it('should survive a restart with full state', async () => {
    const storage1 = new FileRaftStorage<string>(logPath, metaPath);

    // Save Meta
    await storage1.saveMeta(5, 'nodeA');

    // Append 5 entries
    for (let i = 0; i < 5; i++) {
      await storage1.appendEntry({ term: 5, index: i, data: `stroke-${i}`, timestamp: 1000 + i });
    }

    // Now reload using a new instance
    const storage2 = new FileRaftStorage<string>(logPath, metaPath);

    const meta = await storage2.loadMeta();
    expect(meta.term).toBe(5);
    expect(meta.votedFor).toBe('nodeA');

    const log = await storage2.loadLog();
    expect(log.length).toBe(5);
    expect(log[0].index).toBe(0);
    expect(log[0].data).toBe('stroke-0');
    expect(log[4].index).toBe(4);
    expect(log[4].data).toBe('stroke-4');
  });

  it('should truncate logs correctly', async () => {
    const storage = new FileRaftStorage<string>(logPath, metaPath);
    for (let i = 0; i < 5; i++) {
      await storage.appendEntry({ term: 1, index: i, data: `d${i}` });
    }

    await storage.truncateFrom(2);
    const log = await storage.loadLog();
    
    expect(log.length).toBe(2);
    expect(log[0].index).toBe(0);
    expect(log[1].index).toBe(1);

    // Should be able to append again after truncation
    await storage.appendEntry({ term: 2, index: 2, data: `d2-new` });
    const log2 = await storage.loadLog();
    expect(log2.length).toBe(3);
    expect(log2[2].data).toBe('d2-new');
  });
});
