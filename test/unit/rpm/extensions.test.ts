import { getPackageInfo } from '../../../lib/rpm/extensions';
import { IndexEntry, RpmTag, RpmType } from '../../../lib/rpm/types';

describe('getPackageInfo()', () => {
  test('happy path', async () => {
    // Notice how strings must end with a zero byte.
    const name = 'package\0';
    const release = 'rel\0';
    const version = '1.2.3\0';
    const module = 'perl-libwww-perl:6.34:8030020200716155257:b967a9a2\0';
    const size = [0x00, 0x00, 0x00, 0x01]; // 1 in Big Endian
    const sourceRPM = 'package-1.2.3-rel.src.rpm\0';

    const nameEntry = {
      info: {
        tag: RpmTag.NAME,
        type: RpmType.STRING,
        count: 0,
        offset: 0,
      },
      data: Buffer.from(name),
      length: 0,
    };
    const releaseEntry = {
      info: {
        tag: RpmTag.RELEASE,
        type: RpmType.STRING,
        count: 0,
        offset: 0,
      },
      data: Buffer.from(release),
      length: 0,
    };
    const versionEntry = {
      info: {
        tag: RpmTag.VERSION,
        type: RpmType.STRING,
        count: 0,
        offset: 0,
      },
      data: Buffer.from(version),
      length: 0,
    };
    const sizeEntry = {
      info: {
        tag: RpmTag.SIZE,
        type: RpmType.INT32,
        count: 0,
        offset: 0,
      },
      data: Buffer.from(size),
      length: 0,
    };
    const moduleEntry = {
      info: {
        tag: RpmTag.MODULARITYLABEL,
        type: RpmType.STRING,
        count: 0,
        offset: 0,
      },
      data: Buffer.from(module),
      length: 0,
    };
    const sourceRPMEntry = {
      info: {
        tag: RpmTag.SOURCERPM,
        type: RpmType.STRING,
        count: 0,
        offset: 0,
      },
      data: Buffer.from(sourceRPM),
      length: 0,
    };

    const packageEntries: IndexEntry[] = [
      nameEntry,
      releaseEntry,
      versionEntry,
      sizeEntry,
      moduleEntry,
      sourceRPMEntry,
    ];

    await expect(getPackageInfo(packageEntries)).resolves.toEqual({
      name: 'package',
      release: 'rel',
      version: '1.2.3',
      module: 'perl-libwww-perl:6.34:8030020200716155257:b967a9a2',
      size: 1,
      sourceRPM: 'package-1.2.3-rel.src.rpm',
    });
  });

  it('throws on unexpected type', async () => {
    const badType = RpmType.NULL;

    for (const tag of [
      RpmTag.ARCH,
      RpmTag.EPOCH,
      RpmTag.NAME,
      RpmTag.RELEASE,
      RpmTag.SIZE,
      RpmTag.LONGSIZE,
      RpmTag.VERSION,
    ]) {
      const entry = {
        info: {
          tag,
          type: badType,
          count: 0,
          offset: 0,
        },
        data: Buffer.from('irrelevant\0'),
        length: 0,
      };

      await expect(getPackageInfo([entry])).rejects.toThrow(/Unexpected type/);
    }
  });

  it('returns undefined on no matching entries', async () => {
    const nullEntry = {
      info: {
        tag: 0,
        type: RpmType.NULL,
        count: 0,
        offset: 0,
      },
      data: Buffer.alloc(0),
      length: 0,
    };
    await expect(getPackageInfo([nullEntry])).resolves.toBeUndefined();
  });

  it('returns undefined on partially matching entry', async () => {
    // Notice how strings must end with a zero byte.
    const name = 'package\0';
    const release = 'rel\0';
    const version = '1.2.3\0';
    const size = [0x00, 0x00, 0x00, 0x01]; // 1 in Big Endian

    const nameEntry = {
      info: {
        tag: RpmTag.NAME,
        type: RpmType.STRING,
        count: 0,
        offset: 0,
      },
      data: Buffer.from(name),
      length: 0,
    };
    const releaseEntry = {
      info: {
        tag: RpmTag.RELEASE,
        type: RpmType.STRING,
        count: 0,
        offset: 0,
      },
      data: Buffer.from(release),
      length: 0,
    };
    const versionEntry = {
      info: {
        tag: RpmTag.VERSION,
        type: RpmType.STRING,
        count: 0,
        offset: 0,
      },
      data: Buffer.from(version),
      length: 0,
    };
    const sizeEntry = {
      info: {
        tag: RpmTag.SIZE,
        type: RpmType.INT32,
        count: 0,
        offset: 0,
      },
      data: Buffer.from(size),
      length: 0,
    };

    await expect(getPackageInfo([nameEntry])).resolves.toBeUndefined();
    await expect(getPackageInfo([releaseEntry])).resolves.toBeUndefined();
    await expect(getPackageInfo([versionEntry])).resolves.toBeUndefined();
    await expect(getPackageInfo([sizeEntry])).resolves.toBeUndefined();

    await expect(
      getPackageInfo([nameEntry, sizeEntry]),
    ).resolves.toBeUndefined();
    await expect(
      getPackageInfo([nameEntry, sizeEntry, versionEntry]),
    ).resolves.toBeUndefined();
    await expect(
      getPackageInfo([nameEntry, sizeEntry, releaseEntry]),
    ).resolves.toBeUndefined();

    await expect(
      getPackageInfo([nameEntry, releaseEntry]),
    ).resolves.toBeUndefined();
    await expect(
      getPackageInfo([nameEntry, releaseEntry, versionEntry]),
    ).resolves.toBeUndefined();

    await expect(
      getPackageInfo([nameEntry, versionEntry]),
    ).resolves.toBeUndefined();

    await expect(
      getPackageInfo([releaseEntry, versionEntry]),
    ).resolves.toBeUndefined();
    await expect(
      getPackageInfo([releaseEntry, versionEntry, sizeEntry]),
    ).resolves.toBeUndefined();

    await expect(
      getPackageInfo([versionEntry, sizeEntry]),
    ).resolves.toBeUndefined();
  });

  describe('LONGSIZE', () => {
    // v6-format packages (rpm >= 6.0 default) and v4 packages over 4 GiB
    // carry LONGSIZE (INT64) and no SIZE.
    const stringEntry = (tag: RpmTag, value: string): IndexEntry => ({
      info: { tag, type: RpmType.STRING, count: 1, offset: 0 },
      data: Buffer.from(`${value}\0`),
      length: 0,
    });
    const requiredEntries: IndexEntry[] = [
      stringEntry(RpmTag.NAME, 'package'),
      stringEntry(RpmTag.VERSION, '1.2.3'),
      stringEntry(RpmTag.RELEASE, 'rel'),
    ];
    const fiveGiB = 5 * 1024 * 1024 * 1024; // Does not fit in 32 bits.
    const longSizeData = Buffer.alloc(8);
    longSizeData.writeBigUInt64BE(BigInt(fiveGiB));
    const longSizeEntry: IndexEntry = {
      info: { tag: RpmTag.LONGSIZE, type: RpmType.INT64, count: 1, offset: 0 },
      data: longSizeData,
      length: 8,
    };
    const sizeEntry: IndexEntry = {
      info: { tag: RpmTag.SIZE, type: RpmType.INT32, count: 1, offset: 0 },
      data: Buffer.from([0x00, 0x00, 0x00, 0x2a]), // 42
      length: 4,
    };

    it('reads size from LONGSIZE when SIZE is absent', async () => {
      await expect(
        getPackageInfo([...requiredEntries, longSizeEntry]),
      ).resolves.toEqual({
        name: 'package',
        version: '1.2.3',
        release: 'rel',
        size: fiveGiB,
      });
    });

    it('prefers SIZE when both SIZE and LONGSIZE are present', async () => {
      for (const entries of [
        [...requiredEntries, sizeEntry, longSizeEntry],
        [...requiredEntries, longSizeEntry, sizeEntry],
      ]) {
        await expect(getPackageInfo(entries)).resolves.toMatchObject({
          size: 42,
        });
      }
    });
  });
});
