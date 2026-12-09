import { BaseSequencer, type TestSpecification } from "vitest/node";

/**
 * Tes integrasi berbagi satu database, jadi urutannya harus tetap: alfabetis. File yang
 * butuh database kosong (catalog-sync) diberi nama paling awal.
 */
export default class AlphabeticalSequencer extends BaseSequencer {
  override async sort(files: TestSpecification[]): Promise<TestSpecification[]> {
    return [...files].sort((a, b) => a.moduleId.localeCompare(b.moduleId));
  }
}
