update auth.users as auth_user
set raw_user_meta_data = coalesce(auth_user.raw_user_meta_data, '{}'::jsonb) || jsonb_build_object(
  'name', household.resident_name,
  'full_name', household.resident_name,
  'household_unit', household.unit
)
from public.households as household
where household.user_id = auth_user.id
  and (
    auth_user.raw_user_meta_data->>'name' is distinct from household.resident_name
    or auth_user.raw_user_meta_data->>'full_name' is distinct from household.resident_name
  );
