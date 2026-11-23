---
name: Native test boundaries
description: Avoid mocks that hide mobile startup crashes and obsolete renderer-instance queries.
---
Root integration tests must retain the real query provider and hooks, even when native SDKs are stubbed.

**Why:** mocking `useQueryClient` allowed isolated auth-bridge tests to pass while the real application crashed because the bridge mounted outside its provider. Passing isolated component tests did not establish that the app could start.

**How to apply:** render the real root with the real query provider and auth bridge in startup tests. Stub native/Clerk transports, not the provider dependency being verified.

First-run navigation needs an interaction check, not just a screenshot of the welcome screen.

**Why:** a rendered onboarding page looked healthy while a self-redirect and a cached completion gate prevented progression. Tests that replaced routing or tested only storage writes missed this.

**How to apply:** cover the first-run path itself, completion with unavailable storage, and the actual transition to signup. Do not redirect an onboarding route to itself.

The installed React Native Testing Library 14 does not expose `UNSAFE_getByType` on its async render result.

**Why:** tests written against older renderer-instance APIs fail typechecking; native list scrolling/viewability also is not simulated just by rendering.

**How to apply:** use public host queries and input events. For native-only bridges, test a small production helper or an explicit native-component stub rather than copying production logic into a test.
