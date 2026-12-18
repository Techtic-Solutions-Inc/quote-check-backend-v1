import { Injectable } from "@nestjs/common";
import { PassportStrategy } from "@nestjs/passport";
import { Strategy, Profile } from "passport-facebook";
import { ConfigService } from "@nestjs/config";

@Injectable()
export class FacebookStrategy extends PassportStrategy(Strategy, "facebook") {
  constructor(private configService: ConfigService) {
    super({
      clientID: configService.get<string>("FACEBOOK_APP_ID"),
      clientSecret: configService.get<string>("FACEBOOK_APP_SECRET"),
      callbackURL: configService.get<string>("FACEBOOK_CALLBACK_URL"),
      profileFields: ["id", "name", "photos"],
      scope: ["public_profile"], // Changed from ["email"] to avoid permission issues
    });
  }

  async validate(
    accessToken: string,
    refreshToken: string,
    profile: Profile,
    done: (error: any, user?: any, info?: any) => void
  ): Promise<any> {
    const { name, emails, photos, id } = profile;

    // Use email if available, otherwise use Facebook ID as email
    const email = emails && emails.length > 0
      ? emails[0].value
      : `${id}@facebook.temp`;

    const user = {
      email: email,
      first_name: name.givenName || "Facebook",
      last_name: name.familyName || "User",
      profile_pic: photos?.[0]?.value || null,
      accessToken,
      provider: "facebook",
    };
    done(null, user);
  }
}

