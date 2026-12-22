import { Button, Label, ListBox, ListBoxItem, Popover, Select, SelectValue } from 'react-aria-components';
import { BUTTON } from './buttons';
import styles from './dialog.module.css';

/** What a {@link SelectField} offers and does. */
export interface SelectFieldProps {
    readonly label: string;
    readonly options: readonly { readonly id: string; readonly label: string }[];
    readonly selected: string | undefined;
    readonly onChange: (id: string) => void;
    readonly autoFocus?: boolean;
}

/** A labelled choice among options that a menu lists, for more or longer options than radio buttons suit. */
export function SelectField(props: SelectFieldProps) {
    return (
        <Select
            selectedKey={props.selected ?? null}
            onSelectionChange={(key) => key !== null && props.onChange(String(key))}
            autoFocus={props.autoFocus === true}
            className={styles['field'] ?? ''}
        >
            <Label>{props.label}</Label>
            <Button className={BUTTON}>
                <SelectValue />
            </Button>
            <Popover className={styles['popover'] ?? ''}>
                <ListBox items={props.options} className={styles['options'] ?? ''}>
                    {(option) => (
                        <ListBoxItem id={option.id} className={styles['option'] ?? ''}>
                            {option.label}
                        </ListBoxItem>
                    )}
                </ListBox>
            </Popover>
        </Select>
    );
}
