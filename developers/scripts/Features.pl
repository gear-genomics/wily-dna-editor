#!/usr/local/bin/perl -w

# The first step to a new array_features_curated.txt: makes a table with all feature keys, but without colors.
# Reads features_def.txt, the feature table of INSDC, and writes array_features.txt, both in the current directory.
# The colors and shapes have to be filled in by hand. Attention: Create_Array_from_Features.pl writes the same file.

use strict;
use warnings;

my $file = "features_def.txt";
my $output = "array_features.txt";
my $fileContent;

open (OUTFILE, ">$output") or print "Error opening $output for writing";
open (INFILE, "<$file") or print "Error opening $file for reading";

while (<INFILE>) {
    $fileContent .= $_;
}
close(INFILE);

my @arr = split("\n", $fileContent);

my $name = "";


print OUTFILE "Key\tForwardColor\tReverseColor\tShape\n";

foreach (@arr) {
    if ($_ =~ /^Feature Key/) {
        $name = $_;
        $name =~ s/^Feature Key +//g;
        print OUTFILE "$name\t\t\t\n";
    }
    

}

close(OUTFILE);

print "\nDone!!\n";

exit 0;


