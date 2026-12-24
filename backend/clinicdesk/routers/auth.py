from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..db import get_db, utcnow
from ..deps import audit, login_limiter, register_limiter
from ..models import Clinic, Role, User
from ..schemas import ClinicOut, LoginIn, MeOut, PasswordChangeIn, RegisterIn, UserOut
from ..security import (
    check_login,
    clear_session_cookie,
    get_current_user,
    hash_password,
    set_session_cookie,
    verify_password,
)

router = APIRouter(prefix="/api/auth", tags=["auth"])

RESERVED_SLUGS = {"admin", "api", "app", "login", "register", "book", "display", "pricing", "appointment"}


def user_out(user: User) -> UserOut:
    out = UserOut.model_validate(user)
    out.doctor_id = user.doctor.id if user.doctor else None
    return out


def me_out(user: User) -> MeOut:
    return MeOut(user=user_out(user), clinic=ClinicOut.model_validate(user.clinic))


@router.post("/register", response_model=MeOut, status_code=201, dependencies=[Depends(register_limiter)])
def register(data: RegisterIn, request: Request, response: Response, db: Session = Depends(get_db)):
    """Create a clinic and its owner account, then sign the owner in."""
    if data.slug in RESERVED_SLUGS or db.scalar(select(Clinic.id).where(Clinic.slug == data.slug)):
        raise HTTPException(status.HTTP_409_CONFLICT, "that booking link is taken, try another")
    email = data.email.lower()
    if db.scalar(select(User.id).where(func.lower(User.email) == email)):
        raise HTTPException(status.HTTP_409_CONFLICT, "an account with this email already exists")
    clinic = Clinic(
        name=data.clinic_name,
        slug=data.slug,
        city=data.city,
        phone=data.phone,
        email=email,
        timezone=data.timezone,
        currency=data.currency,
    )
    db.add(clinic)
    db.flush()
    user = User(
        clinic_id=clinic.id,
        email=email,
        full_name=data.full_name,
        password_hash=hash_password(data.password),
        role=Role.OWNER,
        last_login_at=utcnow(),
    )
    db.add(user)
    db.flush()
    audit(db, user, clinic.id, "clinic.registered", "clinic", clinic.id, request=request)
    db.commit()
    set_session_cookie(response, user)
    return me_out(user)


@router.post("/login", response_model=MeOut, dependencies=[Depends(login_limiter)])
def login(data: LoginIn, request: Request, response: Response, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(func.lower(User.email) == data.email.lower()))
    if not check_login(user, data.password):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "email or password is incorrect")
    user.last_login_at = utcnow()
    audit(db, user, user.clinic_id, "user.login", "user", user.id, request=request)
    db.commit()
    set_session_cookie(response, user)
    return me_out(user)


@router.post("/logout", status_code=204)
def logout(response: Response):
    clear_session_cookie(response)


@router.get("/me", response_model=MeOut)
def me(user: User = Depends(get_current_user)):
    return me_out(user)


@router.post("/password", status_code=204)
def change_password(
    data: PasswordChangeIn,
    request: Request,
    response: Response,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not verify_password(data.current_password, user.password_hash):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "current password is incorrect")
    user.password_hash = hash_password(data.new_password)
    user.session_version += 1  # signs out every other device
    audit(db, user, user.clinic_id, "user.password_changed", "user", user.id, request=request)
    db.commit()
    set_session_cookie(response, user)


@router.post("/logout-all", status_code=204)
def logout_all(response: Response, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    user.session_version += 1
    db.commit()
    clear_session_cookie(response)
