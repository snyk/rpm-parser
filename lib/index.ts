import { bufferToHashDbValues } from './berkeleydb';
import { bufferToPackageInfo } from './rpm';
import { bufferToNdbValues } from './ndb'; // Import the NDB parser
import { PackageInfo } from './rpm/types';
import { Response, ParserError } from './types';
import { default as initSqlJs } from 'sql.js';
import * as Debug from 'debug';

const debug = Debug('snyk');
/**
 * Get a list of packages given a Buffer that contains an RPM database in BerkeleyDB format.
 * The database is inspected as best-effort, returning all valid/readable entries.
 * @param data An RPM database in BerkeleyDB format.
 */
export async function getPackages(data: Buffer): Promise<Response> {
  try {
    const berkeleyDbValues = await bufferToHashDbValues(data);

    let packagesSkipped = 0;
    let packagesProcessed = 0;

    const rpmPackageInfos = new Array<PackageInfo>();
    for (const entry of berkeleyDbValues) {
      try {
        const packageInfo = await bufferToPackageInfo(entry);
        if (packageInfo !== undefined) {
          rpmPackageInfos.push(packageInfo);
          packagesProcessed += 1;
        } else {
          packagesSkipped += 1;
        }
      } catch (error) {
        packagesSkipped += 1;
      }
    }

    return {
      response: rpmPackageInfos,
      rpmMetadata: {
        packagesProcessed,
        packagesSkipped,
      },
    };
  } catch (error) {
    return {
      response: [],
      error: error as ParserError,
    };
  }
}

export function formatRpmPackageVersion(packageInfo: PackageInfo): string {
  if (packageInfo.epoch === undefined || packageInfo.epoch === 0) {
    return `${packageInfo.version}-${packageInfo.release}`;
  }
  return `${packageInfo.epoch}:${packageInfo.version}-${packageInfo.release}`;
}

/**
 * Get a list of packages given a file path to an Sqlite RPM packages DB.
 * The database is inspected as best-effort, returning all valid/readable entries.
 * @param sqliteFilePath A path to an RPM sqlite Packages DB.
 */
export async function getPackagesSqlite(
  sqliteDbBuffer: Buffer,
): Promise<Response> {
  try {
    const packageInfoBlobs =
      await getBlobsFromPackagesTableSqliteDb(sqliteDbBuffer);

    let packagesSkipped = 0;
    let packagesProcessed = 0;
    const rpmPackageInfos = new Array<PackageInfo>();

    for (const data of packageInfoBlobs) {
      try {
        const packageInfo = await bufferToPackageInfo(data);
        if (packageInfo !== undefined) {
          rpmPackageInfos.push(packageInfo);
          packagesProcessed += 1;
        } else {
          debug('Skipping SQLite package entry with missing required tags');
          packagesSkipped += 1;
        }
      } catch (error) {
        debug(
          `Skipping SQLite package entry due to parsing error: ${(error as ParserError)?.message || String(error)}`,
        );
        packagesSkipped += 1;
      }
    }

    return {
      response: rpmPackageInfos,
      rpmMetadata: {
        packagesProcessed,
        packagesSkipped,
        dbType: 'SQLite',
      },
    };
  } catch (error) {
    return { response: [], error: error as ParserError };
  }
}

// TODO: revisit when new version of sql.js is available
// OR we're able to use sqlite3 (Snyk CLI limitation with native modules)
async function getBlobsFromPackagesTableSqliteDb(
  sqliteDbBuffer: Buffer,
): Promise<Buffer[]> {
  const SQL = await initSqlJs();
  const db = new SQL.Database(sqliteDbBuffer);
  const dbContent = db.exec('SELECT blob FROM Packages');
  const packagesInfoBlobs = dbContent[0].values;
  db.close();
  return packagesInfoBlobs.map((data) => Buffer.from(data[0] as Uint8Array));
}

/**
 * Get a list of packages given a Buffer containing an NDB RPM packages DB.
 * The database is inspected as best-effort, returning all valid/readable entries.
 * @param ndbDbBuffer A Buffer containing an RPM NDB Packages DB.
 */
export async function getPackagesNdb(ndbDbBuffer: Buffer): Promise<Response> {
  try {
    const dbValues = await bufferToNdbValues(ndbDbBuffer);

    let packagesSkipped = 0;
    let packagesProcessed = 0;
    const rpmPackageInfos = new Array<PackageInfo>();

    for (const data of dbValues) {
      try {
        const packageInfo = await bufferToPackageInfo(data);
        if (packageInfo !== undefined) {
          rpmPackageInfos.push(packageInfo);
          packagesProcessed += 1;
        } else {
          packagesSkipped += 1;
        }
      } catch (error) {
        debug(
          `Skipping NDB package entry due to parsing error: ${(error as ParserError)?.message || String(error)}`,
        );
        packagesSkipped += 1;
      }
    }

    return {
      response: rpmPackageInfos,
      rpmMetadata: {
        packagesProcessed,
        packagesSkipped,
        dbType: 'NDB',
      },
    };
  } catch (error) {
    return {
      response: [],
      error: error as ParserError,
    };
  }
}
