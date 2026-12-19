import { useId, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { sessionQuery } from "@/shell/session";
import type {
  InstanceField,
  InstanceSettings,
  InstanceSettingsChange,
  InstanceSettingsRefusal,
  TextSetting,
} from "@/generated/api-types";

const PATH = "/api/settings/instance";
const QUERY_KEY = ["instance-settings"];

/** The text settings, in the order the page shows them. */
const TEXT_FIELDS = [
  { field: "searxngUrl", label: "SearXNG address", hint: "Scout searches the web through it, such as http://localhost:8888.", type: "url" },
  { field: "claudePath", label: "Path of claude", hint: "Only when claude isn't found by itself.", type: "text" },
  { field: "codexPath", label: "Path of codex", hint: "Only when codex isn't found by itself.", type: "text" },
  { field: "ghPath", label: "Path of gh", hint: "Only when gh isn't found by itself.", type: "text" },
  { field: "langfuseBaseUrl", label: "Langfuse address", hint: "Where traces of AI calls go, such as https://cloud.langfuse.com.", type: "url" },
  { field: "langfusePublicKey", label: "Langfuse public key", hint: null, type: "text" },
] as const satisfies ReadonlyArray<{ field: InstanceField; label: string; hint: string | null; type: string }>;

type TextField = (typeof TEXT_FIELDS)[number]["field"];
type Values = Record<TextField, string> & { langfuseSecretKey: string; allowlist: string };

const SET_BY_ENVIRONMENT = "Set by environment";

/** The server refused a change, and said why. */
class Refused extends Error {
  constructor(readonly refusal: InstanceSettingsRefusal) {
    super(refusal.error);
  }
}

/** Refusals that the user can overrule once they have read the warning. */
const WARNINGS: ReadonlyArray<InstanceSettingsRefusal["code"]> = ["signs_you_out", "makes_settings_read_only"];

async function readSettings(): Promise<InstanceSettings> {
  const response = await fetch(PATH);
  if (!response.ok) throw new Error("The instance settings couldn't be loaded.");
  return response.json();
}

/** The instance settings, shared by this page and anything else that shows them. */
export const instanceSettingsQuery = { queryKey: QUERY_KEY, queryFn: readSettings };

async function changeSettings(change: InstanceSettingsChange): Promise<InstanceSettings> {
  const response = await fetch(PATH, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(change),
  });
  if (response.ok) return response.json();
  const body: Partial<InstanceSettingsRefusal> | null = await response.json().catch(() => null);
  if (body?.code) throw new Refused(body as InstanceSettingsRefusal);
  throw new Error(body?.error ?? `The settings couldn't be saved (${response.status}).`);
}

/** The entries of the allowlist's text: one on each line, or separated by commas. */
const entriesOf = (text: string) =>
  text
    .split(/[\n,]/)
    .map((entry) => entry.trim())
    .filter((entry) => entry !== "");

/** What the user changed, as the server takes it. Empty text removes a saved value. */
function changeOf(settings: InstanceSettings, values: Values): InstanceSettingsChange {
  const before = valuesOf(settings);
  const change: InstanceSettingsChange = {};
  for (const { field } of TEXT_FIELDS) {
    if (!settings[field].setByEnvironment && values[field].trim() !== before[field].trim()) {
      change[field] = values[field];
    }
  }
  if (values.langfuseSecretKey !== "") change.langfuseSecretKey = values.langfuseSecretKey;
  const entries = entriesOf(values.allowlist);
  if (entries.join("\n") !== settings.allowlist.entries.join("\n")) change.allowlist = entries;
  return change;
}

/** The form's values for the settings the server sent. The secret is never sent. */
function valuesOf(settings: InstanceSettings): Values {
  const text = (setting: TextSetting) => setting.value ?? "";
  return {
    searxngUrl: text(settings.searxngUrl),
    claudePath: text(settings.claudePath),
    codexPath: text(settings.codexPath),
    ghPath: text(settings.ghPath),
    langfuseBaseUrl: text(settings.langfuseBaseUrl),
    langfusePublicKey: text(settings.langfusePublicKey),
    langfuseSecretKey: "",
    allowlist: settings.allowlist.entries.join("\n"),
  };
}

export function InstanceSettingsPage() {
  const { data: settings, isError } = useQuery(instanceSettingsQuery);

  if (isError) {
    return (
      <div className="p-6" role="alert">
        The instance settings couldn&apos;t be loaded.
      </div>
    );
  }
  if (!settings) return <div className="p-6 text-muted-foreground">Loading instance settings...</div>;
  return <InstanceSettingsForm settings={settings} />;
}

function InstanceSettingsForm({ settings }: { settings: InstanceSettings }) {
  const id = useId();
  const queryClient = useQueryClient();
  const [values, setValues] = useState<Values>(() => valuesOf(settings));
  const [status, setStatus] = useState("");
  /** The change the server warned about, which "Save anyway" sends again. */
  const [warned, setWarned] = useState<{ change: InstanceSettingsChange; message: string } | null>(null);
  const save = useMutation({
    mutationFn: changeSettings,
    onMutate: () => {
      setStatus("");
      setWarned(null);
    },
    onSuccess: (saved, change) => {
      queryClient.setQueryData(QUERY_KEY, saved);
      setValues(valuesOf(saved));
      setStatus("Saved.");
      // A new allowlist may have ended the user's own session.
      if (change.allowlist) void queryClient.invalidateQueries({ queryKey: sessionQuery.queryKey });
    },
    onError: (error, change) => {
      if (error instanceof Refused && WARNINGS.includes(error.refusal.code)) {
        setWarned({ change, message: error.refusal.error });
      }
    },
  });
  const refusal = save.error instanceof Refused ? save.error.refusal : null;
  const failed = save.isError && !warned ? save.error.message : null;
  const invalidField = refusal && !warned ? refusal.field : null;

  const readOnly = !settings.editable;
  const fieldId = (field: InstanceField) => `${id}-${field}`;
  const errorId = `${id}-error`;
  const set = (field: keyof Values) => (event: { target: { value: string } }) =>
    setValues((current) => ({ ...current, [field]: event.target.value }));
  /** The props every field shares. */
  const fieldProps = (field: InstanceField) => ({ id: fieldId(field), invalid: invalidField === field, errorId });

  const submit = () => {
    const change = changeOf(settings, values);
    if (Object.keys(change).length === 0) {
      setStatus("Nothing changed.");
      return;
    }
    save.mutate(change);
  };

  return (
    <div className="p-6 max-w-2xl">
      <h2 className="text-xl font-semibold text-foreground mb-2">Instance Settings</h2>
      <p className="text-sm text-muted-foreground mb-6">
        How this installation works, for everyone who uses it. An environment variable on the server
        wins over a value saved here.
      </p>

      {settings.readOnly && (
        <div className="mb-6 rounded-lg border border-yellow-700/30 bg-yellow-900/20 p-3 text-sm text-yellow-300">
          <p className="font-medium">These settings are read-only.</p>
          <p>{settings.readOnly.message}</p>
        </div>
      )}

      <form
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
        noValidate
      >
        {TEXT_FIELDS.map(({ field, label, hint, type }) => {
          const { setByEnvironment } = settings[field];
          return (
            <Field
              key={field}
              {...fieldProps(field)}
              label={label}
              notes={[setByEnvironment && { key: "environment", text: SET_BY_ENVIRONMENT }, hint && { key: "hint", text: hint }]}
            >
              {(control) => (
                <input
                  {...control}
                  type={type}
                  value={values[field]}
                  onChange={set(field)}
                  readOnly={readOnly || setByEnvironment}
                />
              )}
            </Field>
          );
        })}

        <Field
          {...fieldProps("langfuseSecretKey")}
          label="Langfuse secret key"
          notes={[
            {
              key: "state",
              text: settings.langfuseSecretKey.setByEnvironment
                ? SET_BY_ENVIRONMENT
                : settings.langfuseSecretKey.isSet
                  ? "A key is saved. It is never shown. Type a new one to replace it."
                  : "No key is saved.",
            },
          ]}
        >
          {(control) => (
            <input
              {...control}
              type="password"
              autoComplete="off"
              value={values.langfuseSecretKey}
              onChange={set("langfuseSecretKey")}
              readOnly={readOnly || settings.langfuseSecretKey.setByEnvironment}
            />
          )}
        </Field>

        <Field
          {...fieldProps("allowlist")}
          label="Allowlist"
          notes={[
            settings.allowlist.setByEnvironment && { key: "environment", text: SET_BY_ENVIRONMENT },
            {
              key: "hint",
              text:
                "The GitHub logins and numeric IDs of the people who may sign in, one on each line. Saving ends " +
                "the sessions of people it leaves out.",
            },
          ]}
        >
          {(control) => (
            <textarea
              {...control}
              rows={4}
              value={values.allowlist}
              onChange={set("allowlist")}
              readOnly={readOnly || settings.allowlist.setByEnvironment}
            />
          )}
        </Field>

        {/* Announced when it appears. */}
        <div role="alert" id={errorId} className="mb-4 text-sm text-red-400">
          {failed}
        </div>

        {warned && (
          <div className="mb-4 rounded-lg border border-yellow-700/30 bg-yellow-900/20 p-3 text-sm text-yellow-300">
            <p role="alert">{warned.message}</p>
            <div className="mt-3 flex gap-3">
              <button
                type="button"
                onClick={() => save.mutate({ ...warned.change, confirmed: true })}
                className="rounded-md bg-red-600 px-4 py-2 text-white hover:bg-red-700"
              >
                Save anyway
              </button>
              <button
                type="button"
                onClick={() => {
                  setWarned(null);
                  save.reset();
                }}
                className="rounded-md border border-border px-4 py-2 text-foreground"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {!readOnly && (
          <button
            type="submit"
            disabled={save.isPending}
            className="rounded-md bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50"
          >
            Save
          </button>
        )}
        <p role="status" className="mt-2 text-sm text-green-400">
          {save.isPending ? "Saving..." : status}
        </p>
      </form>
    </div>
  );
}

/** A line under a field that describes it. `key` makes its id unique within the field. */
type Note = { key: string; text: ReactNode };

/** The props a field's control takes from {@link Field}. */
type ControlProps = {
  id: string;
  className: string;
  "aria-invalid": true | undefined;
  "aria-describedby": string | undefined;
};

/**
 * A labelled control with the notes that describe it. When `invalid`, the error at
 * `errorId` describes it too.
 */
function Field({
  id,
  label,
  notes,
  invalid,
  errorId,
  children,
}: {
  id: string;
  label: string;
  notes: ReadonlyArray<Note | false | null>;
  invalid: boolean;
  errorId: string;
  children: (control: ControlProps) => ReactNode;
}) {
  const shown = notes.filter((note): note is Note => Boolean(note));
  const describedBy = [...shown.map((note) => `${id}-${note.key}`), ...(invalid ? [errorId] : [])].join(" ");
  return (
    <div className="mb-5">
      <label htmlFor={id} className="block text-sm font-medium text-foreground mb-1">
        {label}
      </label>
      {children({
        id,
        className:
          "w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground read-only:opacity-70",
        "aria-invalid": invalid || undefined,
        "aria-describedby": describedBy || undefined,
      })}
      {shown.map((note) => (
        <p key={note.key} id={`${id}-${note.key}`} className="mt-1 text-xs text-muted-foreground">
          {note.text}
        </p>
      ))}
    </div>
  );
}
