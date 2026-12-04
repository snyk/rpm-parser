import { readFileSync } from 'fs';
import { join } from 'path';
import { default as initSqlJs } from 'sql.js';
import { getPackagesSqlite } from '../../../lib';

// rpm-6/rpmdb.sqlite holds two one-file noarch packages built with rpm 6.1.0
// (fedora:rawhide): hello-v4 (RPMFORMAT=4, SIZE only) and hello-v6
// (RPMFORMAT=6, LONGSIZE only). Generated with:
//   rpmbuild -bb --define "_rpmformat 4" hello-v4.spec
//   rpmbuild -bb --define "_rpmformat 6" hello-v6.spec
//   rpm --root /r --initdb
//   rpm -i --root /r --nodeps --justdb --noscripts --nosignature *.rpm
//   cp /r/usr/lib/sysimage/rpm/rpmdb.sqlite rpm-6/rpmdb.sqlite
// Expected values from:
//   rpm --root /r -qa --qf '%{NAME} %{VERSION}-%{RELEASE} %{SIZE} %{LONGSIZE} %{RPMFORMAT}\n'
//   hello-v6 1.0-1 (none) 6 6
//   hello-v4 1.0-1 6 6 4  (the %{LONGSIZE} query falls back to SIZE)
const fixture = readFileSync(
  join(__dirname, '..', '..', 'fixtures', 'rpm-6', 'rpmdb.sqlite'),
);

/** Build a minimal RPM header blob from (tag, type, data) entries. */
function header(entries: [number, number, Buffer][]): Buffer {
  const index = Buffer.alloc(entries.length * 16);
  const data: Buffer[] = [];
  let offset = 0;
  entries.forEach(([tag, type, value], i) => {
    index.writeInt32BE(tag, i * 16);
    index.writeUInt32BE(type, i * 16 + 4);
    index.writeInt32BE(offset, i * 16 + 8);
    index.writeUInt32BE(1, i * 16 + 12);
    data.push(value);
    offset += value.length;
  });
  const lengths = Buffer.alloc(8);
  lengths.writeInt32BE(entries.length, 0);
  lengths.writeInt32BE(offset, 4);
  return Buffer.concat([lengths, index, ...data]);
}

async function sqliteWithExtraBlobs(extra: Buffer[]): Promise<Buffer> {
  const SQL = await initSqlJs();
  const db = new SQL.Database(fixture);
  for (const blob of extra) {
    db.run('INSERT INTO Packages (blob) VALUES (?)', [blob]);
  }
  const out = Buffer.from(db.export());
  db.close();
  return out;
}

describe('SQLite Database Parser tests', () => {
  test('parses v6-format packages (LONGSIZE, no SIZE)', async () => {
    const result = await getPackagesSqlite(fixture);

    expect(result.error).toBeUndefined();
    expect(result.response).toHaveLength(2);
    expect(result.response).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: 'hello-v4',
          version: '1.0',
          release: '1',
          size: 6,
        }),
        expect.objectContaining({
          name: 'hello-v6',
          version: '1.0',
          release: '1',
          size: 6,
        }),
      ]),
    );
    expect(result.rpmMetadata).toEqual({
      packagesProcessed: 2,
      packagesSkipped: 0,
      dbType: 'SQLite',
    });
  });

  test('skips unparseable entries instead of failing or returning undefined', async () => {
    const throwsOnParse = Buffer.alloc(8); // index length 0 is rejected
    const missingRequiredTags = header([
      [1004, 6, Buffer.from('summary\0')], // SUMMARY
      [1005, 6, Buffer.from('description\0')], // DESCRIPTION
    ]);
    const db = await sqliteWithExtraBlobs([throwsOnParse, missingRequiredTags]);

    const result = await getPackagesSqlite(db);

    expect(result.error).toBeUndefined();
    expect(result.response).toHaveLength(2);
    expect(result.response).not.toContain(undefined);
    expect(result.response.map((p) => p.name).sort()).toEqual([
      'hello-v4',
      'hello-v6',
    ]);
    expect(result.rpmMetadata).toEqual({
      packagesProcessed: 2,
      packagesSkipped: 2,
      dbType: 'SQLite',
    });
  });
});
