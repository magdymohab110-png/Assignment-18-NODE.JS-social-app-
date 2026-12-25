import { Router } from "express"
import { authentication } from "../../common/middleware/authtication.js";
import US from "./user.service.js"
import { authorization } from "../../common/middleware/authorization.js";
import { RoleEnum } from "../../common/enum/user.enum.js";
import * as UV from "./user.validation.js"
import { Validation } from "../../common/middleware/validation.js";
import { userRole } from "./graphql/user.type.js";

const userRouter = Router();

// get profile
userRouter.get("/profile" , authentication ,authorization(Object.values(RoleEnum) as never[]),US.getProfile )

// update profile
userRouter.patch("/update-profile" , authentication  , Validation(UV.updateProfileSchema)
, US.updateProfile);

// update password
userRouter.patch("/update-password"  , authentication , Validation(UV.updatePasswordSchema)
, US.updatePassword);


// forget password
userRouter.patch("/forget-password" , Validation(UV.forgetPasswordSchema) , US.forgetPassword);

//reset password
userRouter.patch("/reset-password" , Validation(UV.resetPasswordSchema) , US.resetPassword);

// log out user
userRouter.patch("/logout" , authentication , US.logOut);

// delete user
userRouter.delete("/:userId" , authentication,authorization([RoleEnum.admin]),
Validation(UV.deleteUserSchema), US.deleteUser);

export default userRouter;