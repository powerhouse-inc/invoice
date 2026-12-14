import type { Bank } from "document-models/invoice";
import {
  type ComponentPropsWithRef,
  forwardRef,
  type Ref,
  useState,
  useMemo,
} from "react";
import { twMerge } from "tailwind-merge";
import type { EditLegalEntityBankInput } from "./legalEntity.js";
import { CountryForm } from "../components/countryForm.js";
import type { ValidationResult } from "../validation/validationManager.js";
import { Select, TextInput } from "@powerhousedao/document-engineering/ui";
import { focusNextOnEnter, toInputWarnings } from "../utils/inputHelpers.js";
import { isValidIBAN } from "../validation/validationRules.js";
import { STATE_PROVINCE_OPTIONS } from "./legalEntity.js";
import { keysOf, useStoredFieldsDraft } from "./useStoredFieldsDraft.js";

const ACCOUNT_TYPES = ["CHECKING", "SAVINGS", "TRUST"] as const;
type AccountType = (typeof ACCOUNT_TYPES)[number];

const ACCOUNT_TYPE_OPTIONS = ACCOUNT_TYPES.map((type) => ({
  label: type,
  value: type,
}));

const SEPA_SWIFT_CURRENCIES = ["EUR", "DKK", "GBP", "CHF", "JPY"];

function toAccountType(value: string | string[]): AccountType | undefined {
  const selected = Array.isArray(value) ? value[0] : value;
  return ACCOUNT_TYPES.find((type) => type === selected);
}

function selectedValue(value: string | string[]): string {
  return Array.isArray(value) ? (value.at(0) ?? "") : value;
}

export type LegalEntityBankSectionProps = Omit<
  ComponentPropsWithRef<"div">,
  "children"
> & {
  /** The document's bank (nested address / intermediary bank), or `{}` when none is set. */
  readonly value: Partial<Bank>;
  readonly onChange: (value: EditLegalEntityBankInput) => void;
  readonly countryvalidation?: ValidationResult | null;
  readonly ibanvalidation?: ValidationResult | null;
  readonly bicvalidation?: ValidationResult | null;
  readonly routingNumbervalidation?: ValidationResult | null;
  readonly banknamevalidation?: ValidationResult | null;
  readonly accountNumbervalidation?: ValidationResult | null;
  readonly currency: string;
};

type BankField = keyof EditLegalEntityBankInput;

/** The fields typed into a text input (the account types are selects). */
type TextBankField = Exclude<
  BankField,
  "accountType" | "accountTypeIntermediary"
>;

/** Flat, editable copy of the bank: one string per `EditLegalEntityBankInput` field. */
type BankFormState = Record<BankField, string>;

type TextBankFields = Partial<Record<TextBankField, string>>;

/** Flattens the stored bank. Missing values are "", so null → "" is no change. */
function flattenBankInput(value: Partial<Bank>): BankFormState {
  const address = value.address;
  const intermediary = value.intermediaryBank;
  return {
    name: value.name ?? "",
    streetAddress: address?.streetAddress ?? "",
    extendedAddress: address?.extendedAddress ?? "",
    city: address?.city ?? "",
    postalCode: address?.postalCode ?? "",
    country: address?.country ?? "",
    stateProvince: address?.stateProvince ?? "",
    ABA: value.ABA ?? "",
    BIC: value.BIC ?? "",
    SWIFT: value.SWIFT ?? "",
    accountNum: value.accountNum ?? "",
    accountType: value.accountType ?? "",
    beneficiary: value.beneficiary ?? "",
    memo: value.memo ?? "",
    nameIntermediary: intermediary?.name ?? "",
    streetAddressIntermediary: intermediary?.address.streetAddress ?? "",
    extendedAddressIntermediary: intermediary?.address.extendedAddress ?? "",
    cityIntermediary: intermediary?.address.city ?? "",
    postalCodeIntermediary: intermediary?.address.postalCode ?? "",
    countryIntermediary: intermediary?.address.country ?? "",
    stateProvinceIntermediary: intermediary?.address.stateProvince ?? "",
    ABAIntermediary: intermediary?.ABA ?? "",
    BICIntermediary: intermediary?.BIC ?? "",
    SWIFTIntermediary: intermediary?.SWIFT ?? "",
    accountNumIntermediary: intermediary?.accountNum ?? "",
    accountTypeIntermediary: intermediary?.accountType ?? "",
    beneficiaryIntermediary: intermediary?.beneficiary ?? "",
    memoIntermediary: intermediary?.memo ?? "",
  };
}

function hasIntermediaryData(state: BankFormState): boolean {
  return !!(
    state.accountNumIntermediary ||
    state.nameIntermediary ||
    state.beneficiaryIntermediary ||
    state.ABAIntermediary ||
    state.BICIntermediary ||
    state.SWIFTIntermediary ||
    state.streetAddressIntermediary ||
    state.cityIntermediary ||
    state.countryIntermediary
  );
}

export const LegalEntityBankSection = forwardRef(
  function LegalEntityBankSection(
    props: LegalEntityBankSectionProps,
    ref: Ref<HTMLDivElement>,
  ) {
    const {
      value,
      onChange,
      countryvalidation,
      ibanvalidation,
      bicvalidation,
      routingNumbervalidation,
      banknamevalidation,
      accountNumbervalidation,
      currency,
      ...divProps
    } = props;
    const stored = useMemo(() => flattenBankInput(value), [value]);
    // A stored change (a blurred field's dispatch, a PDF import) overwrites
    // only the fields it changed, so unblurred typing elsewhere survives.
    const [localState, setLocalState] = useStoredFieldsDraft(stored);

    // Ticked when the bank has intermediary data, and kept ticked once the
    // user ticks it, before any intermediary field has been saved.
    const storedHasIntermediary = hasIntermediaryData(stored);
    const [showIntermediary, setShowIntermediary] = useState(
      storedHasIntermediary,
    );
    const [prevStoredHasIntermediary, setPrevStoredHasIntermediary] = useState(
      storedHasIntermediary,
    );
    if (storedHasIntermediary !== prevStoredHasIntermediary) {
      setPrevStoredHasIntermediary(storedHasIntermediary);
      if (storedHasIntermediary) setShowIntermediary(true);
    }

    function setFields(fields: Partial<BankFormState>) {
      setLocalState((prevState) => ({ ...prevState, ...fields }));
    }

    /** Dispatches the fields whose value differs from the stored one. */
    function commit(fields: TextBankFields) {
      const input: TextBankFields = {};
      for (const field of keysOf(fields)) {
        const next = fields[field];
        if (next !== undefined && next !== stored[field]) input[field] = next;
      }
      if (keysOf(input).length > 0) onChange(input);
    }

    function createInputHandler(field: TextBankField) {
      return function handleFieldChange(
        event: React.ChangeEvent<HTMLInputElement>,
      ) {
        setFields({ [field]: event.target.value });
      };
    }

    function createBlurHandler(field: TextBankField) {
      return function handleFieldBlur(
        event: React.FocusEvent<HTMLInputElement>,
      ) {
        commit({ [field]: event.target.value });
      };
    }

    /**
     * SWIFT/BIC is one input, shown as `BIC || SWIFT`; it writes the same code
     * to both so what is shown is what is stored, and clearing it clears both.
     */
    function swiftBicHandlers(
      bicField: TextBankField,
      swiftField: TextBankField,
    ) {
      return {
        value: localState[bicField] || localState[swiftField],
        onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
          setFields({
            [bicField]: event.target.value,
            [swiftField]: event.target.value,
          });
        },
        onBlur: (event: React.FocusEvent<HTMLInputElement>) => {
          commit({
            [bicField]: event.target.value,
            [swiftField]: event.target.value,
          });
        },
      };
    }

    function handleSelect(field: TextBankField, selected: string) {
      setFields({ [field]: selected });
      commit({ [field]: selected });
    }

    const usdIbanPayment = useMemo(
      () => isValidIBAN(localState.accountNum) && currency === "USD",
      [localState.accountNum, currency],
    );
    const isSepaCurrency = SEPA_SWIFT_CURRENCIES.includes(currency);
    const mainSwiftBic = swiftBicHandlers("BIC", "SWIFT");
    const intermediarySwiftBic = swiftBicHandlers(
      "BICIntermediary",
      "SWIFTIntermediary",
    );

    return (
      <div
        {...divProps}
        className={twMerge(
          "rounded-lg border border-border bg-card p-4 sm:p-6",
          props.className,
        )}
        ref={ref}
      >
        <h3 className="mb-4 text-lg font-semibold text-foreground">
          Banking Information
        </h3>
        <div className="space-y-6">
          <div className="space-y-4">
            <div className="space-y-2">
              <div>
                <label className="block text-sm font-medium text-foreground mb-1">
                  Account Number
                  {isValidIBAN(localState.accountNum) && (
                    <span className="ml-2 text-status-success font-medium">
                      IBAN
                    </span>
                  )}
                </label>
                <TextInput
                  value={localState.accountNum}
                  placeholder="Account Number"
                  onBlur={createBlurHandler("accountNum")}
                  onChange={createInputHandler("accountNum")}
                  className="h-10 w-full text-md mb-2 border-border"
                  warnings={toInputWarnings(
                    // Prefer the first failing validation between IBAN and generic account number
                    (() => {
                      const firstInvalid =
                        (ibanvalidation && !ibanvalidation.isValid
                          ? ibanvalidation
                          : null) ||
                        (accountNumbervalidation &&
                          !accountNumbervalidation.isValid &&
                          accountNumbervalidation);
                      return (
                        firstInvalid ||
                        ibanvalidation ||
                        accountNumbervalidation ||
                        null
                      );
                    })(),
                  )}
                  onKeyDown={focusNextOnEnter}
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <label className="block mb-1 text-sm font-medium text-foreground">
                    Account Type
                  </label>
                  <Select
                    className="h-10 w-full text-md mb-2 text-foreground border-border"
                    options={ACCOUNT_TYPE_OPTIONS}
                    contentClassName="bg-popover border border-border"
                    value={localState.accountType}
                    onChange={(selected) => {
                      const accountType = toAccountType(selected);
                      if (!accountType) return;
                      setFields({ accountType });
                      if (accountType !== stored.accountType) {
                        onChange({ accountType });
                      }
                    }}
                  />
                </div>
                <div className="space-y-2">
                  {isSepaCurrency ? (
                    <TextInput
                      {...mainSwiftBic}
                      label="SWIFT/BIC"
                      placeholder="SWIFT/BIC"
                      className="h-10 w-full text-md mb-2 border-border"
                      warnings={toInputWarnings(bicvalidation)}
                      onKeyDown={focusNextOnEnter}
                    />
                  ) : (
                    <div>
                      <TextInput
                        value={localState.ABA}
                        label="Routing Number (ABA/ACH)"
                        placeholder="Routing Number (ABA/ACH)"
                        onBlur={createBlurHandler("ABA")}
                        onChange={createInputHandler("ABA")}
                        className="h-10 w-full text-md mb-2 border-border"
                        warnings={toInputWarnings(
                          usdIbanPayment ? null : routingNumbervalidation,
                        )}
                        onKeyDown={focusNextOnEnter}
                      />
                      <TextInput
                        {...mainSwiftBic}
                        label="SWIFT/BIC"
                        placeholder="SWIFT/BIC"
                        className="h-10 w-full text-md mb-2 border-border"
                        warnings={toInputWarnings(bicvalidation)}
                        onKeyDown={focusNextOnEnter}
                      />
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <TextInput
              value={localState.beneficiary}
              label="Beneficiary"
              placeholder="Beneficiary Name"
              onBlur={createBlurHandler("beneficiary")}
              onChange={createInputHandler("beneficiary")}
              className="h-10 w-full text-md mb-2 border-border"
              onKeyDown={focusNextOnEnter}
            />
          </div>

          <div className="space-y-4">
            <TextInput
              value={localState.name}
              label="Bank Name"
              placeholder="Bank Name"
              onBlur={createBlurHandler("name")}
              onChange={createInputHandler("name")}
              className="h-10 w-full text-md mb-2 border-border"
              warnings={toInputWarnings(banknamevalidation)}
              onKeyDown={focusNextOnEnter}
            />
          </div>

          <div className="space-y-4">
            <div className="space-y-4 rounded-lg">
              <TextInput
                value={localState.streetAddress}
                label="Bank Address"
                placeholder="Street Address"
                onBlur={createBlurHandler("streetAddress")}
                onChange={createInputHandler("streetAddress")}
                className="h-10 w-full text-md mb-2 border-border"
                onKeyDown={focusNextOnEnter}
              />
              <TextInput
                value={localState.extendedAddress}
                placeholder="Extended Address"
                onBlur={createBlurHandler("extendedAddress")}
                onChange={createInputHandler("extendedAddress")}
                className="h-10 w-full text-md mb-2 border-border"
                onKeyDown={focusNextOnEnter}
              />
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <TextInput
                  value={localState.city}
                  label="City"
                  placeholder="City"
                  onBlur={createBlurHandler("city")}
                  onChange={createInputHandler("city")}
                  className="h-10 w-full text-md mb-2 border-border"
                  onKeyDown={focusNextOnEnter}
                />
                <div className="space-y-2">
                  {localState.country === "US" ? (
                    <>
                      <label className="mb-2 block text-sm font-medium text-foreground">
                        State/Province
                      </label>
                      <Select
                        className="h-10 w-full text-md mb-2 text-foreground border-border"
                        options={STATE_PROVINCE_OPTIONS}
                        value={localState.stateProvince}
                        onChange={(selected) =>
                          handleSelect("stateProvince", selectedValue(selected))
                        }
                        searchable={true}
                      />
                    </>
                  ) : (
                    <TextInput
                      value={localState.stateProvince}
                      label="State/Province"
                      placeholder="State/Province"
                      onBlur={createBlurHandler("stateProvince")}
                      onChange={createInputHandler("stateProvince")}
                      className="h-10 w-full text-md mb-2 border-border"
                      onKeyDown={focusNextOnEnter}
                    />
                  )}
                </div>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <TextInput
                  value={localState.postalCode}
                  label="Postal Code"
                  placeholder="Postal Code"
                  onBlur={createBlurHandler("postalCode")}
                  onChange={createInputHandler("postalCode")}
                  className="h-10 w-full text-md mb-2 border-border"
                  onKeyDown={focusNextOnEnter}
                />
                <CountryForm
                  label="Country"
                  country={localState.country}
                  handleInputChange={createInputHandler("country")}
                  handleBlur={createBlurHandler("country")}
                  className="h-10 w-full text-md mb-2 border-border"
                  validation={countryvalidation}
                />
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <TextInput
              value={localState.memo}
              label="Memo"
              placeholder="Memo"
              onBlur={createBlurHandler("memo")}
              onChange={createInputHandler("memo")}
              className="h-10 w-full text-md mb-2 border-border"
              onKeyDown={focusNextOnEnter}
            />
          </div>

          <div className="pt-4">
            <label className="flex items-center space-x-2">
              <input
                checked={showIntermediary}
                className="size-4 rounded border-input text-primary focus:ring-2 focus:ring-ring"
                id="showIntermediary"
                onChange={(event) => setShowIntermediary(event.target.checked)}
                type="checkbox"
              />
              <span className="text-sm font-medium text-foreground">
                Include Intermediary Bank
              </span>
            </label>
          </div>

          {showIntermediary ? (
            <div className="bg-primary/10 mt-4 space-y-6 rounded-lg border border-primary/30 p-4 sm:p-6">
              <h3 className="text-lg font-semibold text-foreground">
                Intermediary Bank Details
              </h3>
              <div className="space-y-6">
                <div className="space-y-4">
                  <div className="space-y-2">
                    <TextInput
                      value={localState.accountNumIntermediary}
                      label="Account Number"
                      placeholder="Intermediary Account Number"
                      onBlur={createBlurHandler("accountNumIntermediary")}
                      onChange={createInputHandler("accountNumIntermediary")}
                      className="h-10 w-full text-md mb-2 border-border"
                      onKeyDown={focusNextOnEnter}
                    />
                  </div>

                  <div className="space-y-2">
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div className="space-y-2">
                        <label className="block mb-1 text-sm font-medium text-foreground">
                          Account Type
                        </label>
                        <Select
                          className="h-10 w-full text-md mb-2 text-foreground border-border"
                          options={ACCOUNT_TYPE_OPTIONS}
                          value={localState.accountTypeIntermediary}
                          onChange={(selected) => {
                            const accountTypeIntermediary =
                              toAccountType(selected);
                            if (!accountTypeIntermediary) return;
                            setFields({ accountTypeIntermediary });
                            if (
                              accountTypeIntermediary !==
                              stored.accountTypeIntermediary
                            ) {
                              onChange({ accountTypeIntermediary });
                            }
                          }}
                        />
                      </div>
                      <div className="space-y-2">
                        {isSepaCurrency ? (
                          <TextInput
                            {...intermediarySwiftBic}
                            label="SWIFT/BIC"
                            placeholder="SWIFT/BIC"
                            className="h-10 w-full text-md mb-2 border-border"
                            onKeyDown={focusNextOnEnter}
                          />
                        ) : (
                          <div>
                            <TextInput
                              value={localState.ABAIntermediary}
                              label="Routing Number (ABA/ACH)"
                              placeholder="Routing Number (ABA/ACH)"
                              onBlur={createBlurHandler("ABAIntermediary")}
                              onChange={createInputHandler("ABAIntermediary")}
                              className="h-10 w-full text-md mb-2 border-border"
                              onKeyDown={focusNextOnEnter}
                            />
                            <TextInput
                              {...intermediarySwiftBic}
                              label="SWIFT/BIC"
                              placeholder="SWIFT/BIC"
                              className="h-10 w-full text-md mb-2 border-border"
                              onKeyDown={focusNextOnEnter}
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="space-y-4">
                  <TextInput
                    value={localState.beneficiaryIntermediary}
                    label="Beneficiary"
                    placeholder="Intermediary Beneficiary Name"
                    onBlur={createBlurHandler("beneficiaryIntermediary")}
                    onChange={createInputHandler("beneficiaryIntermediary")}
                    className="h-10 w-full text-md mb-2 border-border"
                    onKeyDown={focusNextOnEnter}
                  />
                </div>

                <div className="space-y-4">
                  <TextInput
                    value={localState.nameIntermediary}
                    label="Bank Name"
                    placeholder="Intermediary Bank Name"
                    onBlur={createBlurHandler("nameIntermediary")}
                    onChange={createInputHandler("nameIntermediary")}
                    className="h-10 w-full text-md mb-2 border-border"
                    onKeyDown={focusNextOnEnter}
                  />
                </div>

                <div className="space-y-4">
                  <div className="space-y-4 rounded-lg">
                    <TextInput
                      value={localState.streetAddressIntermediary}
                      label="Bank Address"
                      placeholder="Street Address"
                      onBlur={createBlurHandler("streetAddressIntermediary")}
                      onChange={createInputHandler("streetAddressIntermediary")}
                      className="h-10 w-full text-md mb-2 border-border"
                      onKeyDown={focusNextOnEnter}
                    />
                    <TextInput
                      value={localState.extendedAddressIntermediary}
                      placeholder="Extended Address"
                      onBlur={createBlurHandler("extendedAddressIntermediary")}
                      onChange={createInputHandler(
                        "extendedAddressIntermediary",
                      )}
                      className="h-10 w-full text-md mb-2 border-border"
                      onKeyDown={focusNextOnEnter}
                    />
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <TextInput
                        value={localState.cityIntermediary}
                        label="City"
                        placeholder="City"
                        onBlur={createBlurHandler("cityIntermediary")}
                        onChange={createInputHandler("cityIntermediary")}
                        className="h-10 w-full text-md mb-2 border-border"
                        onKeyDown={focusNextOnEnter}
                      />
                      <div className="space-y-2">
                        {localState.countryIntermediary === "US" ? (
                          <>
                            <label className="mb-2 block text-sm font-medium text-foreground">
                              State/Province
                            </label>
                            <Select
                              className="h-10 w-full text-md mb-2 text-foreground border-border"
                              options={STATE_PROVINCE_OPTIONS}
                              value={localState.stateProvinceIntermediary}
                              onChange={(selected) =>
                                handleSelect(
                                  "stateProvinceIntermediary",
                                  selectedValue(selected),
                                )
                              }
                              searchable={true}
                            />
                          </>
                        ) : (
                          <TextInput
                            value={localState.stateProvinceIntermediary}
                            label="State/Province"
                            placeholder="State/Province"
                            onBlur={createBlurHandler(
                              "stateProvinceIntermediary",
                            )}
                            onChange={createInputHandler(
                              "stateProvinceIntermediary",
                            )}
                            className="h-10 w-full text-md mb-2 border-border"
                            onKeyDown={focusNextOnEnter}
                          />
                        )}
                      </div>
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <TextInput
                        value={localState.postalCodeIntermediary}
                        label="Postal Code"
                        placeholder="Postal Code"
                        onBlur={createBlurHandler("postalCodeIntermediary")}
                        onChange={createInputHandler("postalCodeIntermediary")}
                        className="h-10 w-full text-md mb-2 border-border"
                        onKeyDown={focusNextOnEnter}
                      />
                      <CountryForm
                        label="Country"
                        country={localState.countryIntermediary}
                        handleInputChange={createInputHandler(
                          "countryIntermediary",
                        )}
                        handleBlur={createBlurHandler("countryIntermediary")}
                        className="h-10 w-full text-md mb-2 border-border"
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <TextInput
                    value={localState.memoIntermediary}
                    label="Memo"
                    placeholder="Memo"
                    onBlur={createBlurHandler("memoIntermediary")}
                    onChange={createInputHandler("memoIntermediary")}
                    className="h-10 w-full text-md mb-2 border-border"
                    onKeyDown={focusNextOnEnter}
                  />
                </div>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    );
  },
);
