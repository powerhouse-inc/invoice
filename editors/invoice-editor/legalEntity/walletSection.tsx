import { type ComponentProps, useMemo } from "react";
import { twMerge } from "tailwind-merge";
import type { EditLegalEntityWalletInput } from "./legalEntity.js";
import type { ValidationResult } from "../validation/validationManager.js";
import { Select, TextInput } from "@powerhousedao/document-engineering/ui";
import { getAllChainConfigs } from "../utils/utils.js";
import { focusNextOnEnter, toInputWarnings } from "../utils/inputHelpers.js";
import { useStoredFieldsDraft } from "./useStoredFieldsDraft.js";

/** The wallet as the form edits it: one string per input. */
type WalletFormState = {
  address: string;
  chainId: string;
  chainName: string;
};

const CHAIN_PRESETS = getAllChainConfigs().map((config) => ({
  chainName: config.chainName,
  chainId: config.chainId,
}));

const CHAIN_OPTIONS = CHAIN_PRESETS.map((preset) => ({
  label: preset.chainName,
  value: preset.chainId,
}));

export type LegalEntityWalletSectionProps = Omit<
  ComponentProps<"div">,
  "children" | "onChange"
> & {
  readonly value: EditLegalEntityWalletInput;
  readonly onChange: (value: EditLegalEntityWalletInput) => void;
  readonly walletvalidation?: ValidationResult | null;
  readonly chainvalidation?: ValidationResult | null;
};

export const LegalEntityWalletSection = (
  props: LegalEntityWalletSectionProps,
) => {
  const { value, onChange, walletvalidation, chainvalidation, ...divProps } =
    props;
  const stored = useMemo<WalletFormState>(
    () => ({
      address: value.address ?? "",
      chainId: value.chainId ?? "",
      chainName: value.chainName ?? "",
    }),
    [value.address, value.chainId, value.chainName],
  );
  // A stored change overwrites only the fields it changed, so an address
  // typed but not yet blurred survives a chain change landing.
  const [localState, setLocalState] = useStoredFieldsDraft(stored);

  const handleInputChange = (
    field: keyof WalletFormState,
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    setLocalState((prev) => ({
      ...prev,
      [field]: event.target.value,
    }));
  };

  const handleBlur = (
    field: keyof WalletFormState,
    event: React.FocusEvent<HTMLInputElement>,
  ) => {
    const newValue = event.target.value;
    if (newValue === stored[field]) return;
    onChange({ [field]: newValue });
  };

  // Find the selected option by chainId
  const selectedChain = CHAIN_OPTIONS.find(
    (opt) => opt.value === localState.chainId,
  )?.value;

  const handleChainChange = (value: string | string[]) => {
    const chainId = Array.isArray(value) ? value[0] : value;
    const preset = CHAIN_PRESETS.find((p) => p.chainId === chainId);
    if (preset) {
      setLocalState((prev) => ({
        ...prev,
        chainId: preset.chainId,
        chainName: preset.chainName,
      }));
      onChange({
        chainId: preset.chainId,
        chainName: preset.chainName,
      });
    }
  };

  return (
    <div
      {...divProps}
      className={twMerge(
        "rounded-lg border border-border bg-card p-4 sm:p-6",
        props.className,
      )}
    >
      <div className="grid grid-cols-1 gap-4 items-center sm:grid-cols-2">
        <h3 className="mb-4 text-lg font-semibold text-foreground">
          Wallet Information
        </h3>
        <div>
          <Select
            style={{ width: "100%" }}
            options={CHAIN_OPTIONS}
            value={selectedChain || ""}
            onChange={handleChainChange}
            placeholder="Select Chain"
            contentClassName="bg-popover border border-border"
            className="text-foreground border-border"
          />
          {chainvalidation && !chainvalidation.isValid && (
            <p className="mt-1 text-xs text-status-warning">
              {chainvalidation.message}
            </p>
          )}
        </div>
      </div>
      <div className="space-y-6">
        <div className="space-y-4">
          <TextInput
            value={localState.address}
            label="Wallet Address"
            placeholder="0x..."
            onBlur={(e) => handleBlur("address", e)}
            onChange={(e) => handleInputChange("address", e)}
            warnings={toInputWarnings(walletvalidation)}
            onKeyDown={focusNextOnEnter}
            className="border-border"
          />
        </div>
      </div>
    </div>
  );
};
