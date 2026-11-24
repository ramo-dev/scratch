import { PluginKey } from "@tiptap/pm/state";
import { createNoteReferenceSuggestion } from "./WikilinkSuggestion";

const noteMentionSuggestionPluginKey = new PluginKey("noteMentionSuggestion");

/**
 * `@` is a second trigger for the same note reference as `[[`. Selecting an
 * item inserts the existing `wikilink` node, so notes keep storing `[[Title]]`.
 */
export const NoteMentionSuggestion = createNoteReferenceSuggestion({
  name: "noteMentionSuggestion",
  char: "@",
  pluginKey: noteMentionSuggestionPluginKey,
});
