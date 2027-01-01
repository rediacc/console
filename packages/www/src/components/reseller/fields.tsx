/** The fields of the application of a reseller: each with its label, its problem and, where it helps, a hint. */
import type React from 'react';
import type { Field, ResellerWords } from './application';

export const idOf = (field: Field) => `reseller-${field}`;

export interface FieldProps {
  field: Field;
  label: string;
  /** In words; a field with one is marked for a screen reader too. */
  problem?: string;
  /** "optional" behind the label. */
  optional?: string;
  hint?: React.ReactNode;
}

const describedBy = ({ field, problem, hint }: Pick<FieldProps, 'field' | 'problem' | 'hint'>) =>
  [hint && `${idOf(field)}-hint`, problem && `${idOf(field)}-problem`].filter(Boolean).join(' ') ||
  undefined;

/** What an input needs to belong to its label, its hint and its problem. */
export const inputProps = (props: FieldProps) => ({
  id: idOf(props.field),
  'aria-invalid': props.problem ? true : undefined,
  'aria-describedby': describedBy(props),
});

const Label: React.FC<Pick<FieldProps, 'label' | 'optional'>> = ({ label, optional }) => (
  <>
    {label}
    {optional && <span className="reseller-optional"> ({optional})</span>}
  </>
);

const Below: React.FC<FieldProps> = ({ field, problem, hint }) => (
  <>
    {hint && (
      <p className="reseller-hint" id={`${idOf(field)}-hint`}>
        {hint}
      </p>
    )}
    {problem && (
      <p className="partner-form-error" id={`${idOf(field)}-problem`}>
        {problem}
      </p>
    )}
  </>
);

export const TextField: React.FC<FieldProps & { children: React.ReactNode }> = ({
  children,
  ...props
}) => (
  <div className="partner-form-field">
    <label htmlFor={idOf(props.field)}>
      <Label {...props} />
    </label>
    {children}
    <Below {...props} />
  </div>
);

/** Several inputs under one question. */
export const GroupField: React.FC<FieldProps & { children: React.ReactNode }> = ({
  children,
  ...props
}) => (
  <fieldset className="reseller-group" aria-describedby={describedBy(props)}>
    <legend>
      <Label {...props} />
    </legend>
    {children}
    <Below {...props} />
  </fieldset>
);

interface LanguagesProps {
  words: ResellerWords['form'];
  /** The tags with their names, by name. */
  options: readonly { tag: string; name: string }[];
  chosen: readonly string[];
  most: number;
  input: ReturnType<typeof inputProps>;
  disabled: boolean;
  onChange: (languages: readonly string[]) => void;
}

/** The chosen languages as buttons that take them away, and one list to add the next. */
export const LanguagesInput: React.FC<LanguagesProps> = ({
  words,
  options,
  chosen,
  most,
  input,
  disabled,
  onChange,
}) => {
  const nameOf = (tag: string) => options.find((option) => option.tag === tag)?.name ?? tag;
  return (
    <div className="reseller-languages">
      {chosen.map((tag) => (
        <button
          key={tag}
          type="button"
          className="reseller-language"
          data-track="cta_click"
          aria-label={words.removeLanguage.replace('{{language}}', nameOf(tag))}
          disabled={disabled}
          onClick={() => {
            onChange(chosen.filter((other) => other !== tag));
            document.getElementById(input.id)?.focus();
          }}
        >
          {nameOf(tag)}
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="m6 6 12 12M18 6 6 18" />
          </svg>
        </button>
      ))}
      <select
        {...input}
        aria-label={words.addLanguage}
        value=""
        disabled={disabled || chosen.length >= most}
        onChange={(event) => onChange([...chosen, event.target.value])}
      >
        <option value="">{words.addLanguage}</option>
        {options
          .filter(({ tag }) => !chosen.includes(tag))
          .map(({ tag, name }) => (
            <option key={tag} value={tag}>
              {name}
            </option>
          ))}
      </select>
    </div>
  );
};
