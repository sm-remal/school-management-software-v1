"use client";

import { actionOrder, moduleLabels, type PermissionGroup } from "../types/role.types";

// Turns a module row on or off. Only permissions the editor may grant are
// changed; anything else in the row is left exactly as it was.
const toggleModule = (
  selected: readonly string[],
  group: PermissionGroup,
  grantable: ReadonlySet<string>,
  on: boolean,
): string[] => {
  const codes = group.permissions.map((permission) => permission.code).filter((code) => grantable.has(code));
  return on
    ? [...new Set([...selected, ...codes])]
    : selected.filter((code) => !codes.includes(code));
};

type PermissionMatrixProps = Readonly<{
  groups: readonly PermissionGroup[];
  selected: readonly string[];
  // Permissions the editor holds organization-wide; others cannot be added.
  grantable: ReadonlySet<string>;
  readOnly: boolean;
  onChange: (codes: string[]) => void;
}>;

const PermissionMatrix = ({ groups, selected, grantable, readOnly, onChange }: PermissionMatrixProps) => (
  <div className="overflow-x-auto border border-border">
    <table className="min-w-full text-sm">
      <thead className="border-b border-border bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
        <tr>
          <th className="px-3 py-2 text-left">Area</th>
          {actionOrder.map((action) => (
            <th className="px-3 py-2 text-center" key={action}>
              {action}
            </th>
          ))}
          {readOnly ? null : <th className="px-3 py-2 text-center">All</th>}
        </tr>
      </thead>
      <tbody className="divide-y divide-border">
        {groups.map((group) => {
          const grantableInRow = group.permissions.filter((permission) => grantable.has(permission.code));
          const allOn =
            grantableInRow.length > 0 && grantableInRow.every((permission) => selected.includes(permission.code));
          return (
            <tr key={group.module}>
              <th className="px-3 py-2 text-left font-medium" scope="row">
                {moduleLabels[group.module] ?? group.module}
              </th>
              {actionOrder.map((action) => {
                const permission = group.permissions.find((entry) => entry.action === action);
                if (!permission) {
                  return <td className="px-3 py-2 text-center text-muted-foreground" key={action}>·</td>;
                }
                const checked = selected.includes(permission.code);
                const canGrant = grantable.has(permission.code);
                return (
                  <td className="px-3 py-2 text-center" key={action}>
                    <input
                      aria-label={`${moduleLabels[group.module] ?? group.module}: ${action}`}
                      checked={checked}
                      // Removing is always allowed; adding needs the permission yourself.
                      disabled={readOnly || (!checked && !canGrant)}
                      onChange={(event) =>
                        onChange(
                          event.target.checked
                            ? [...selected, permission.code]
                            : selected.filter((code) => code !== permission.code),
                        )
                      }
                      title={canGrant ? permission.description : `${permission.description} (you do not hold this permission)`}
                      type="checkbox"
                    />
                  </td>
                );
              })}
              {readOnly ? null : (
                <td className="px-3 py-2 text-center">
                  <input
                    aria-label={`All of ${moduleLabels[group.module] ?? group.module}`}
                    checked={allOn}
                    disabled={grantableInRow.length === 0}
                    onChange={(event) => onChange(toggleModule(selected, group, grantable, event.target.checked))}
                    type="checkbox"
                  />
                </td>
              )}
            </tr>
          );
        })}
      </tbody>
    </table>
  </div>
);

export { PermissionMatrix, toggleModule };
