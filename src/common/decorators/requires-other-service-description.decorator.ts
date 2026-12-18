import {
  registerDecorator,
  ValidationArguments,
  ValidationOptions,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from "class-validator";
import { requiresOtherServiceDescription } from "../utils/service-category-matching.util";

@ValidatorConstraint({ name: "requiresOtherServiceDescription", async: false })
export class RequiresOtherServiceDescriptionConstraint
  implements ValidatorConstraintInterface
{
  validate(value: unknown, args: ValidationArguments): boolean {
    const object = args.object as {
      service_categories?: string[];
      other_service_description?: string;
    };
    const categories = object.service_categories;

    if (!requiresOtherServiceDescription(categories)) {
      return true;
    }

    const description =
      typeof value === "string" ? value : object.other_service_description;

    return typeof description === "string" && description.trim().length >= 3;
  }

  defaultMessage(): string {
    return "A specific service description is required when the Other category is selected";
  }
}

export function RequiresOtherServiceDescription(
  validationOptions?: ValidationOptions,
) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      target: object.constructor,
      propertyName,
      options: validationOptions,
      constraints: [],
      validator: RequiresOtherServiceDescriptionConstraint,
    });
  };
}
