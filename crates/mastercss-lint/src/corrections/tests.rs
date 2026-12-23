use super::*;

const PRESET: &str = include_str!("../../../../packages/preset/src/default-manifest.json");

fn assert_corrections(cases: &[(&str, &[&str])]) {
    let session = LintSession::create(PRESET).unwrap();
    let invalid = HashSet::new();
    let corrector = Corrector::new(&session, &invalid).unwrap();
    let failures = cases
        .iter()
        .filter_map(|(class_name, expected)| {
            let actual = corrector.corrections(class_name).unwrap();
            (actual != *expected)
                .then(|| format!("{class_name}: {actual:?}, expected {expected:?}"))
        })
        .collect::<Vec<_>>();
    assert!(failures.is_empty(), "{}", failures.join("\n"));
}

#[test]
fn corrects_prefix_variants_into_suffixes() {
    assert_corrections(&[
        ("hover:bg-red-500", &["bg-red-50:hover"]),
        ("md:flex", &["flex@md"]),
        ("dark:md:hover:bg-black", &["bg-black:hover@dark@md"]),
        ("first:mt-0", &["mt(0):first-child"]),
        ("group-hover:flex", &["flex:is(.group:hover_*)"]),
        ("peer-checked:block", &["block:is(.peer:checked~*)"]),
        ("data-[state=open]:block", &["block[data-state=open]"]),
        ("aria-expanded:block", &["block[aria-expanded=true]"]),
        ("placeholder:fg-gray-50", &["fg-gray-50::placeholder"]),
        ("max-[600px]:hidden", &["hidden@media(width<600px)"]),
        ("@md:flex", &["flex@container(--md)"]),
        ("!flex", &["flex!"]),
        ("md:!flex", &[]),
        ("flex@<md", &["flex@max-md"]),
        ("flex@>=md", &["flex@md"]),
    ]);
}

#[test]
fn corrects_values_written_as_selectors() {
    assert_corrections(&[
        ("flex:col", &["flex-col"]),
        ("flex:col@md", &["flex-col@md"]),
        ("overflow:hidden", &["overflow-hidden"]),
        ("block:first", &["block:first-child"]),
        ("block:odd", &["block:nth-child(odd)"]),
        ("p:16", &["p-md", "p(16)"]),
        ("p:16px:hover@sm!", &["p-md:hover@sm!", "p(16):hover@sm!"]),
        ("gap:1rem", &["(gap:1rem)"]),
        ("ai:center", &["items-center"]),
        ("font:bold", &["font-bold"]),
        ("w:full", &["w-full"]),
        ("{p:16;m:0}", &["p-md m(0)"]),
    ]);
}

#[test]
fn corrects_names_and_scales_of_other_utility_systems() {
    assert_corrections(&[
        ("rounded-lg", &["r-lg"]),
        ("rounded-t-lg", &["rtl-lg rtr-lg"]),
        ("rounded-full", &["pill"]),
        ("p-4", &["p-md", "p(16)"]),
        ("-mt-2", &["-mt-xs", "(margin-top:-8px)"]),
        ("p-2.5", &["p(10)"]),
        ("text-gray-500", &["fg-gray-50"]),
        ("text-base", &["text-md"]),
        ("bg-black/50", &["bg-black/.5"]),
        ("border", &["b(1)"]),
        ("border-gray-200", &["b-gray-20"]),
        ("border-b-2", &["bb(2)"]),
        ("w-1/2", &["(width:50%)"]),
        ("h-screen", &["(height:100vh)"]),
        ("min-h-dvh", &["(min-height:100dvh)"]),
        ("size-10", &["w(40) h(40)"]),
        ("grid-cols-3", &["grid-cols(3)"]),
        ("line-clamp-2", &["clamp-lines(2)"]),
        ("col-span-2", &["grid-col-span(2)"]),
        ("z-10", &["(z-index:10)"]),
        ("opacity-50", &["(opacity:.5)"]),
        ("cursor-pointer", &["(cursor:pointer)"]),
        ("justify-items-center", &["(justify-items:center)"]),
        ("flex-1", &["(flex:1)"]),
        ("shrink-0", &["shrink(0)"]),
        ("leading-tight", &["(line-height:1.25)"]),
        ("duration-200", &["(transition-duration:200ms)"]),
        ("tabular-nums", &["(font-variant-numeric:tabular-nums)"]),
        ("-translate-y-1/2", &["(translate:0_-50%)"]),
        ("translate-x-full", &["(translate:100%)"]),
        ("rel", &["relative"]),
        ("abs", &["absolute"]),
        ("p-x-md", &["px-md"]),
        ("m-t(8)", &["mt-xs", "mt(8)"]),
        ("r-t-sm", &["rtl-sm rtr-sm"]),
        ("b-b", &["bb(1)"]),
        ("ai-center", &["items-center"]),
        ("jc-space-between", &["justify-between"]),
        ("bg-[#fff]", &["(background-color:#fff)"]),
        ("w-[50%]", &["(width:50%)"]),
        ("w-(--size)", &["(width:var(--size))"]),
        ("[mask-type:luminance]", &["(mask-type:luminance)"]),
    ]);
}

#[test]
fn corrects_arguments_a_utility_does_not_take() {
    assert_corrections(&[
        ("w(full)", &["w-full"]),
        ("flex(col)", &["flex-col"]),
        ("font(14)", &["font-sm", "(font-size:14px)"]),
        ("fs(14)", &["font-sm", "(font-size:14px)"]),
        ("lh(1.5)", &["(line-height:1.5)"]),
        ("ls(-1px)", &["(letter-spacing:-1px)"]),
        ("r-full", &["pill"]),
        ("d(flex)", &["flex"]),
        ("h(7rem)", &["(height:7rem)"]),
        ("w(50%)", &["(width:50%)"]),
        ("max-w(30rem)", &["(max-width:30rem)"]),
        ("size(2.5rem)", &["(width:2.5rem) (height:2.5rem)"]),
        ("size(40)", &["w(40) h(40)"]),
        ("br(1px)", &["br(1)"]),
        ("b(1px_solid_red)", &["(border:1px_solid_red)"]),
        ("bg(#fff)", &["(background-color:#fff)"]),
        ("fg(gray-50)", &["fg-gray-50"]),
        ("z(10)", &["(z-index:10)"]),
        ("opacity(.5)", &["(opacity:.5)"]),
        ("leading(1.5)", &["(line-height:1.5)"]),
        ("text(16)", &["font-md", "(font-size:16px)"]),
        ("lines(2)", &["clamp-lines(2)"]),
        ("col-span(2)@lg", &["grid-col-span(2)@lg"]),
        ("(p:16px)", &["p-md", "p(16)"]),
        ("(w:50%)", &["(width:50%)"]),
        ("(widht:50%):hover", &["(width:50%):hover"]),
        ("(aling-items:center)", &["items-center"]),
    ]);
}

#[test]
fn corrects_near_names_without_guessing_author_classes() {
    assert_corrections(&[
        ("blok", &["block"]),
        ("item-center", &["items-center"]),
        ("justify-beetween", &["justify-between"]),
        ("fg-gary-50", &["fg-gray-50"]),
        ("btn", &[]),
        ("js-toggle", &[]),
        ("card", &[]),
        ("card__title", &[]),
        ("[--x:y]", &[]),
        ("swiper-slide", &[]),
        ("bg-foo", &[]),
        // Names that begin with a property are still names.
        ("page-header", &[]),
        ("container-fluid", &[]),
        ("content-area", &[]),
        ("flex-container", &[]),
        ("grid-item", &[]),
        ("filter-bar", &[]),
        ("transition-fade", &[]),
        ("text-wrapper", &[]),
        ("line-item", &[]),
        ("b-line", &[]),
        ("-cursor-grab", &[]),
        ("cursor-grab", &["(cursor:grab)"]),
        ("list-disc", &["(list-style-type:disc)"]),
        ("will-change-transform", &["(will-change:transform)"]),
    ]);
}

#[test]
fn reports_misspelled_properties_but_not_unlisted_ones() {
    assert_eq!(intended_property("p"), Some("padding"));
    assert_eq!(intended_property("widht"), Some("width"));
    for name in ["width", "--widht", "-webkit-foo", "future-property", "zoo"] {
        assert_eq!(intended_property(name), None, "{name}");
    }
}
