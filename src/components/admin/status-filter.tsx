import { Button } from "@/components/ui/button";
import { SelectField } from "@/components/ui/field";

/** Works without scripting: a plain GET form. */
export function StatusFilter({ labels, value }: { labels: Record<string, [string, string]>; value?: string }) {
  return (
    <form className="mb-4 flex max-w-md items-end gap-3">
      <SelectField label="Status" name="status" defaultValue={value ?? ""} className="flex-1"><option value="">All</option>{Object.entries(labels).map(([key, [label]]) => <option key={key} value={key}>{label}</option>)}</SelectField>
      <Button type="submit" variant="quiet">Apply</Button>
    </form>
  );
}
