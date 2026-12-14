import { type Status } from "document-models/invoice";
import {
  accountIbanRule,
  bicNumberRule,
  bankNameRule,
  currencyRule,
  ethereumAddressRule,
  invoiceNumberRule,
  issuerPostalCodeRule,
  issuerStreetAddressRule,
  issuerCityRule,
  payerEmailRule,
  lineItemRule,
  mainCountryRule,
  bankCountryRule,
  routingNumberRule,
  accountNumberRule,
  walletChainRule,
} from "./validationRules.js";

// Types for validation
export type ValidationSeverity = "error" | "warning" | "none";

export type ValidationResult = {
  isValid: boolean;
  message: string;
  severity: ValidationSeverity;
};

export type ValidationRule = {
  field: string;
  validate: (value: any, context?: any) => ValidationResult;
  appliesTo: {
    currencies: string[];
    statusTransitions: {
      from: Status[];
      to: Status[];
    };
  };
};

export type ValidationContext = {
  currency: string;
  currentStatus: Status;
  targetStatus: Status;
};

// Validation rules registry
const validationRules: readonly ValidationRule[] = [
  invoiceNumberRule,
  ethereumAddressRule,
  currencyRule,
  mainCountryRule,
  bankCountryRule,
  accountIbanRule,
  bicNumberRule,
  bankNameRule,
  issuerStreetAddressRule,
  issuerCityRule,
  issuerPostalCodeRule,
  payerEmailRule,
  lineItemRule,
  routingNumberRule,
  accountNumberRule,
  walletChainRule,
];

// Helper to check if a rule applies to the current context
function ruleAppliesToContext(
  rule: ValidationRule,
  context: ValidationContext,
): boolean {
  const { currencies, statusTransitions } = rule.appliesTo;
  const currencyMatches =
    currencies.includes("ALL") || currencies.includes(context.currency);
  const statusMatches =
    statusTransitions.from.includes(context.currentStatus) &&
    statusTransitions.to.includes(context.targetStatus);

  return currencyMatches && statusMatches;
}

// Main validation function
export function validateField(
  field: string,
  value: any,
  context: ValidationContext,
): ValidationResult | null {
  const applicableRules = validationRules.filter(
    (rule) => rule.field === field && ruleAppliesToContext(rule, context),
  );

  if (applicableRules.length === 0) {
    return null;
  }

  // Run all applicable rules and return the first failure or the last success
  let lastResult: ValidationResult | null = null;

  for (const rule of applicableRules) {
    const result = rule.validate(value);
    if (!result.isValid) {
      return result; // Return first failure
    }
    lastResult = result;
  }

  return lastResult;
}
