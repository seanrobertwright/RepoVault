// The commit status that records a tag's release tests. release-tests.mjs sets it, and
// publish-check.mjs requires it to be success, so both take its name from here.

/** The release tests, as release.yml names their jobs. */
export const RELEASE_TEST_JOBS = ["installer-tests", "docker-tests", "browser-tests", "contract-tests"];

/**
 * The status's context for `tag`, such as `release-tests/v2.0.0`. Each tag has its own, so
 * a trial of the same commit never stands in for the release.
 */
export const releaseTestsContext = (tag) => `release-tests/${tag}`;
