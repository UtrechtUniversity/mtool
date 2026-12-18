import { Checkbox as CheckboxBox } from "@mtool/ui/components/checkbox";
import { Input } from "@mtool/ui/components/input";
import { Label } from "@mtool/ui/components/label";
import { Textarea } from "@mtool/ui/components/textarea";
import { cn } from "@mtool/ui/lib/utils";
import { createContext, useContext, useId, type ReactNode } from "react";

// The size of the help texts of every Field below it; Study creation sets a larger size than the default (#404).
export const HelpSize = createContext("text-xs");

/** A form row of the reference version (`vh/field`): label left, control and help text right. */
export function Field({
  label,
  help,
  warning,
  children,
  htmlFor,
  helpClassName,
}: {
  label: string;
  help?: ReactNode;
  warning?: boolean;
  children: ReactNode;
  htmlFor?: string;
  helpClassName?: string;
}) {
  const helpSize = useContext(HelpSize);
  return (
    <div className="mb-6 gap-3 md:grid md:grid-cols-12" data-warning={warning || undefined}>
      <Label htmlFor={htmlFor} className="mb-2 block text-base font-bold text-heading md:col-span-3 md:mb-0 md:pt-2">
        {label}
      </Label>
      <div className="space-y-1 md:col-span-9">
        {children}
        {help !== undefined && <p className={cn(helpSize, helpClassName, warning && "text-destructive")}>{help}</p>}
      </div>
    </div>
  );
}

export function TextField(props: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  help?: string;
  required?: boolean;
  showWarning?: boolean;
  multiline?: boolean;
  placeholder?: string;
}) {
  const id = useId();
  const warn = !!props.required && !!props.showWarning && props.value.trim() === "";
  const common = {
    id,
    value: props.value,
    placeholder: props.placeholder,
    "aria-invalid": warn || undefined,
    onChange: (e: { target: { value: string } }) => props.onChange(e.target.value),
  };
  return (
    <Field label={props.label} htmlFor={id} help={props.help ?? (props.required ? "Required." : "Optional.")} warning={warn}>
      {props.multiline ? <Textarea {...common} /> : <Input type="text" {...common} />}
    </Field>
  );
}

export function Checkbox({
  label,
  checked,
  onChange,
  ariaLabel,
}: {
  label?: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
  ariaLabel?: string;
}) {
  const id = useId();
  return (
    <div className="flex items-center gap-2 py-0.5">
      <CheckboxBox id={id} aria-label={ariaLabel} checked={checked} onCheckedChange={(c) => onChange(c === true)} />
      {label !== undefined && (
        <Label htmlFor={id} className="font-normal">
          {label}
        </Label>
      )}
    </div>
  );
}
