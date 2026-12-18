import {
  registerDecorator,
  ValidationArguments,
  ValidationOptions,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from "class-validator";
import { REQUIRED_DOCUMENT_TYPES } from "../constants/document-types.constant";

@ValidatorConstraint({ name: "ContainsRequiredDocuments", async: false })
export class ContainsRequiredDocumentsConstraint implements ValidatorConstraintInterface {
  validate(documents: any[], args: ValidationArguments): boolean {
    if (!documents || !Array.isArray(documents)) {
      return false;
    }

    const documentTypes = documents.map((doc) => doc.documentType);
    return REQUIRED_DOCUMENT_TYPES.every((requiredType) =>
      documentTypes.includes(requiredType)
    );
  }

  defaultMessage(args: ValidationArguments): string {
    return `All required documents must be uploaded: Business License, Workman's Compensation, and Insurance Certificate.`;
  }
}

export function ContainsRequiredDocuments(
  validationOptions?: ValidationOptions
) {
  return (object: any, propertyName: string) => {
    registerDecorator({
      name: "ContainsRequiredDocuments",
      target: object.constructor,
      propertyName,
      options: validationOptions,
      validator: ContainsRequiredDocumentsConstraint,
    });
  };
}
