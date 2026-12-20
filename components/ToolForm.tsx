"use client";

import { useId, useState, type FormEvent } from "react";
import { useMutation } from "convex/react";
import { api } from "../convex/_generated/api";
import {
  TOOL_CATEGORIES,
  TOOL_CONDITIONS,
  type ToolCategory,
  type ToolCondition,
} from "../lib/constants";
import { messageOf } from "../lib/errors";
import type { ToolView } from "../lib/types";

type ToolFormProps =
  | { mode: "create"; onDone?: () => void; onCancel?: () => void }
  | { mode: "edit"; tool: ToolView; onDone?: () => void; onCancel?: () => void };

/** Shared create/edit form. Ownership and validation are re-checked in Convex. */
export function ToolForm(props: ToolFormProps) {
  const { mode, onDone, onCancel } = props;
  const createTool = useMutation(api.tools.create);
  const updateTool = useMutation(api.tools.update);
  const fieldId = useId();

  const [name, setName] = useState(mode === "edit" ? props.tool.name : "");
  const [category, setCategory] = useState<ToolCategory>(
    mode === "edit" ? props.tool.category : "power tools",
  );
  const [condition, setCondition] = useState<ToolCondition>(
    mode === "edit" ? props.tool.condition : "good",
  );
  const [description, setDescription] = useState(mode === "edit" ? props.tool.description : "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const trimmedName = name.trim();
      const trimmedDescription = description.trim();
      if (props.mode === "edit") {
        await updateTool({
          toolId: props.tool._id,
          name: trimmedName,
          category,
          condition,
          description: trimmedDescription,
        });
      } else {
        await createTool({
          name: trimmedName,
          category,
          condition,
          description: trimmedDescription,
        });
        setName("");
        setCategory("power tools");
        setCondition("good");
        setDescription("");
      }
      onDone?.();
    } catch (caught) {
      setError(messageOf(caught, "We couldn't save this tool. Check the fields and try again."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="form-card" onSubmit={handleSubmit} noValidate={false}>
      <h3>{mode === "edit" ? "Edit listing" : "List a tool"}</h3>
      {error ? (
        <p className="alert alert-error" role="alert">
          {error}
        </p>
      ) : null}

      <div className="form-grid">
        <div className="field">
          <label htmlFor={`${fieldId}-name`}>Tool name</label>
          <input
            id={`${fieldId}-name`}
            name="name"
            type="text"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="e.g. Cordless drill"
            minLength={2}
            maxLength={80}
            required
            autoComplete="off"
          />
        </div>

        <div className="field">
          <label htmlFor={`${fieldId}-category`}>Category</label>
          <select
            id={`${fieldId}-category`}
            name="category"
            value={category}
            onChange={(event) => setCategory(event.target.value as ToolCategory)}
          >
            {TOOL_CATEGORIES.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label htmlFor={`${fieldId}-condition`}>Condition</label>
          <select
            id={`${fieldId}-condition`}
            name="condition"
            value={condition}
            onChange={(event) => setCondition(event.target.value as ToolCondition)}
          >
            {TOOL_CONDITIONS.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="field">
        <label htmlFor={`${fieldId}-description`}>Short description</label>
        <textarea
          id={`${fieldId}-description`}
          name="description"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          placeholder="What is it, what's included, and anything a borrower should know before picking it up?"
          minLength={10}
          maxLength={500}
          required
        />
        <span className="field-hint">10–500 characters.</span>
      </div>

      <div className="form-actions">
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? "Saving…" : mode === "edit" ? "Save changes" : "List tool"}
        </button>
        {onCancel ? (
          <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={saving}>
            Cancel
          </button>
        ) : null}
      </div>
    </form>
  );
}
