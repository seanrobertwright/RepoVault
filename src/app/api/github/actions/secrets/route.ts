import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";
import _sodium from "libsodium-wrappers";

export const GET = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  if (!owner || !repo) {
    return NextResponse.json({ error: "owner and repo required" }, { status: 400 });
  }

  try {
    const { data } = await octokit.rest.actions.listRepoSecrets({ owner, repo });
    return NextResponse.json(data);
  } catch (error) {
    const status =
      typeof error === "object" && error !== null && "status" in error
        ? (error as { status?: number }).status
        : undefined;
    if (status === 403 || status === 404) {
      return NextResponse.json({ total_count: 0, secrets: [], restricted: true });
    }
    throw error;
  }
});

export const PUT = withGitHubSession(async (req, octokit) => {
  const { owner, repo, name, value } = await req.json();
  if (!owner || !repo || !name || !value) {
    return NextResponse.json({ error: "owner, repo, name, value required" }, { status: 400 });
  }

  // Get repo public key for encryption
  const { data: keyData } = await octokit.rest.actions.getRepoPublicKey({ owner, repo });

  // Encrypt the secret value with libsodium
  await _sodium.ready;
  const binKey = _sodium.from_base64(keyData.key, _sodium.base64_variants.ORIGINAL);
  const binVal = _sodium.from_string(value);
  const encBytes = _sodium.crypto_box_seal(binVal, binKey);
  const encrypted = _sodium.to_base64(encBytes, _sodium.base64_variants.ORIGINAL);

  await octokit.rest.actions.createOrUpdateRepoSecret({
    owner, repo, secret_name: name,
    encrypted_value: encrypted,
    key_id: keyData.key_id,
  });

  return NextResponse.json({ success: true });
});

export const DELETE = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  const name = req.nextUrl.searchParams.get("name");
  if (!owner || !repo || !name) {
    return NextResponse.json({ error: "owner, repo, name required" }, { status: 400 });
  }

  await octokit.rest.actions.deleteRepoSecret({ owner, repo, secret_name: name });
  return NextResponse.json({ success: true });
});
