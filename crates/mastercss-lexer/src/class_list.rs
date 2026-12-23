use super::{ASCII_WHITESPACE, ClassListTokenRange, SourceRange};

pub fn collect_class_list_token_ranges(class_list: &str) -> Vec<ClassListTokenRange> {
    let units: Vec<u16> = class_list.encode_utf16().collect();
    let mut ranges = Vec::new();
    let mut index = 0_usize;
    while index < units.len() {
        while index < units.len() && ASCII_WHITESPACE.contains(&units[index]) {
            index += 1;
        }
        if index == units.len() {
            break;
        }
        let start = index;
        while index < units.len() && !ASCII_WHITESPACE.contains(&units[index]) {
            index += 1;
        }
        let token = String::from_utf16_lossy(&units[start..index]);
        ranges.push(ClassListTokenRange {
            range: SourceRange {
                start: start as u32,
                end: index as u32,
            },
            token,
        });
    }
    ranges
}
