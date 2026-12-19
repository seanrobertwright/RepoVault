//! Who may change the instance settings. HTTP can't reach the desktop owner yet, because
//! nothing records one until #77, so the rule is checked here.

use repovault_core::{Editors, ReadOnly, Standing};

fn standing(people_on_allowlist: u64, on_allowlist: bool, owner: bool) -> Standing {
    Standing {
        people_on_allowlist,
        on_allowlist,
        owner,
    }
}

#[test]
fn on_desktop_the_owner_may_always_edit_and_nobody_else_may() {
    for people in [0, 1, 2, 5] {
        assert_eq!(Editors::Owner.check(standing(people, true, true)), Ok(()));
        assert_eq!(Editors::Owner.check(standing(people, false, true)), Ok(()));
        assert_eq!(
            Editors::Owner.check(standing(people, true, false)),
            Err(ReadOnly::NotOwner)
        );
    }
}

#[test]
fn on_the_web_only_the_one_person_on_the_allowlist_may_edit() {
    let web = Editors::OnlyAllowedPerson;
    assert_eq!(web.check(standing(1, true, false)), Ok(()));
    assert_eq!(
        web.check(standing(1, false, false)),
        Err(ReadOnly::NotOnAllowlist)
    );
    assert_eq!(
        web.check(standing(0, true, false)),
        Err(ReadOnly::EveryoneAllowed)
    );
    assert_eq!(
        web.check(standing(2, true, true)),
        Err(ReadOnly::SeveralPeople)
    );
}
